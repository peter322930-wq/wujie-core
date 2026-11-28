// ============================================================================
// 付費娛樂付費功能 ｜ 附身之書 (Possession Book)
// 手持附身之書，點擊（攻擊／互動）生物即可附身，取得該生物的控制權。
// 限制：不可附身玩家與 Boss；成功附身時消耗一本書；時間到自動解除。
// 操作：移動＝操控生物｜跳躍＝上升｜潛行＝下降｜潛行＋跳躍按住 1 秒解除
//       也可在聊天欄輸入「解除附身」。
// ============================================================================
import * as mc from "@minecraft/server";

const { world, system, ItemStack, EquipmentSlot } = mc;

export const POSSESSION_BOOKS = {
  10: {
    minutes: 10,
    price: 50000,
    name: "§d§l附身之書 §7(10 分鐘)§r",
    tag: "§8◆ 附身之書 10 分鐘 ◆"
  },
  20: {
    minutes: 20,
    price: 100000,
    name: "§5§l附身之書 §7(20 分鐘)§r",
    tag: "§8◆ 附身之書 20 分鐘 ◆"
  }
};

const BOOK_KEYS = [10, 20];
const BOSS_IDS = ["minecraft:ender_dragon", "minecraft:wither", "minecraft:warden", "minecraft:elder_guardian"];
// 會飛的生物：按住跳躍上升、平時緩降
const FLYERS = [
  "minecraft:ghast", "minecraft:happy_ghast", "minecraft:blaze", "minecraft:phantom", "minecraft:bee",
  "minecraft:parrot", "minecraft:allay", "minecraft:bat", "minecraft:vex", "minecraft:breeze"
];
// 水中生物：給予水下呼吸與海豚的恩惠
const SWIMMERS = [
  "minecraft:cod", "minecraft:salmon", "minecraft:pufferfish", "minecraft:tropicalfish", "minecraft:squid",
  "minecraft:glow_squid", "minecraft:dolphin", "minecraft:guardian", "minecraft:axolotl", "minecraft:tadpole",
  "minecraft:turtle", "minecraft:drowned"
];
const MELEE_CD_TICKS = 10;
const RELEASE_COMBO_TICKS = 20;
const START_GUARD_MS = 800;

const active = new Map();
const guards = new Map();
let started = false;
let hasHurtRedirect = false;

// ---------------------------------------------------------------------------
// 生物特殊技能
// ---------------------------------------------------------------------------
const DOUBLE_TAP_MS = 320;

const SKILLS = {
  "minecraft:enderman": { kind: "teleport", cd: 30 },
  "minecraft:creeper": { kind: "explode", cd: 60 },
  "minecraft:skeleton": { kind: "bolt", cd: 20, range: 24, dmg: 4, sound: "random.bow" },
  "minecraft:stray": { kind: "bolt", cd: 20, range: 24, dmg: 4, effect: "slowness", amp: 1, dur: 100, sound: "random.bow" },
  "minecraft:bogged": { kind: "bolt", cd: 20, range: 24, dmg: 3, effect: "poison", amp: 0, dur: 80, sound: "random.bow" },
  "minecraft:pillager": { kind: "bolt", cd: 25, range: 24, dmg: 4, sound: "crossbow.shoot" },
  "minecraft:blaze": { kind: "fire", cd: 20, range: 20, dmg: 5, sound: "mob.blaze.shoot" },
  "minecraft:ghast": { kind: "fire", cd: 40, range: 28, dmg: 8, sound: "mob.ghast.fireball" },
  "minecraft:shulker": { kind: "bolt", cd: 30, range: 16, dmg: 4, effect: "levitation", amp: 0, dur: 60, sound: "mob.shulker.shoot" },
  "minecraft:snow_golem": { kind: "bolt", cd: 15, range: 14, dmg: 1, effect: "slowness", amp: 0, dur: 60, sound: "random.bow" },
  "minecraft:llama": { kind: "bolt", cd: 20, range: 12, dmg: 1, knock: true, sound: "mob.llama.spit" },
  "minecraft:guardian": { kind: "beam", cd: 30, range: 16, dmg: 4, sound: "mob.guardian.attack" },
  "minecraft:witch": { kind: "magic", cd: 40, range: 12, dmg: 3, effect: "poison", amp: 1, dur: 120, sound: "mob.witch.throw" },
  "minecraft:evoker": { kind: "magic", cd: 40, range: 12, dmg: 5, effect: "weakness", amp: 0, dur: 120, sound: "mob.evocation_illager.cast_spell" },
  "minecraft:iron_golem": { kind: "smash", cd: 20, range: 5, dmg: 15, sound: "mob.irongolem.throw" },
  "minecraft:ravager": { kind: "smash", cd: 25, range: 5, dmg: 12 },
  "minecraft:goat": { kind: "smash", cd: 25, range: 6, dmg: 4 }
};

const MELEE_DAMAGE = {
  "minecraft:iron_golem": 15,
  "minecraft:ravager": 12,
  "minecraft:hoglin": 6,
  "minecraft:zoglin": 6,
  "minecraft:polar_bear": 6,
  "minecraft:panda": 6,
  "minecraft:vindicator": 6,
  "minecraft:wolf": 4,
  "minecraft:wither_skeleton": 4,
  "minecraft:skeleton": 3,
  "minecraft:zombie": 3,
  "minecraft:husk": 3,
  "minecraft:drowned": 3,
  "minecraft:zombie_villager": 3,
  "minecraft:pillager": 3,
  "minecraft:magma_cube": 3,
  "minecraft:spider": 2,
  "minecraft:cave_spider": 2,
  "minecraft:endermite": 2,
  "minecraft:slime": 2,
  "minecraft:llama": 2,
  "minecraft:goat": 2,
  "minecraft:sheep": 2,
  "minecraft:fox": 2,
  "minecraft:silverfish": 1,
  "minecraft:cow": 1,
  "minecraft:pig": 1,
  "minecraft:chicken": 1,
  "minecraft:rabbit": 1,
  "minecraft:villager": 0,
  "minecraft:wandering_trader": 0
};

const MELEE_EFFECT = {
  "minecraft:wither_skeleton": ["wither", 1, 100],
  "minecraft:cave_spider": ["poison", 0, 80],
  "minecraft:husk": ["hunger", 1, 120]
};

function skillMsg(player, text) {
  try { player.onScreenDisplay.setActionBar(text); } catch (err) {}
}

function aimTarget(entity, player, range, excludeId) {
  let dir = { x: 0, y: 0, z: 1 };
  try { dir = player.getViewDirection(); } catch (err) {}
  const ox = entity.location.x;
  const oy = entity.location.y + 1.2;
  const oz = entity.location.z;
  let list = [];
  try {
    list = entity.dimension.getEntities({ location: { x: ox, y: oy, z: oz }, maxDistance: range });
  } catch (err) {
    return null;
  }
  let best = null;
  let bestD = 1e9;
  for (const t of list) {
    if (!t || !t.isValid) continue;
    if (t.id === entity.id || t.id === excludeId) continue;
    if (t.typeId === "minecraft:item" || t.typeId === "minecraft:xp_orb") continue;
    const dx = t.location.x - ox;
    const dy = t.location.y + 0.8 - oy;
    const dz = t.location.z - oz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.01) continue;
    const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
    if (dot < 0.7) continue;
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function trail(dim, from, to, particle) {
  try {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const n = Math.max(2, Math.min(10, Math.floor(dist)));
    for (let i = 1; i <= n; i++) {
      const f = i / (n + 1);
      dim.spawnParticle(particle, { x: from.x + dx * f, y: from.y + dy * f, z: from.z + dz * f });
    }
  } catch (err) {}
}

function applyHit(target, dmg, source, effect, amp, dur, knock) {
  try {
    target.applyDamage(dmg, { cause: "entityAttack", damagingEntity: source });
  } catch (err) {
    try { target.applyDamage(dmg); } catch (err2) {}
  }
  if (effect) {
    try { target.addEffect(effect, dur || 100, { amplifier: amp || 0, showParticles: true }); } catch (err) {}
  }
  if (knock) {
    try {
      const dx = target.location.x - source.location.x;
      const dz = target.location.z - source.location.z;
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      target.applyImpulse({ x: (dx / l) * 1.1, y: 0.35, z: (dz / l) * 1.1 });
    } catch (err) {}
  }
}

function useSkill(st) {
  if (!st) return;
  const player = st.player;
  if (!player || !player.isValid) return;
  const mob = world.getEntity(st.entityId);
  if (!mob || !mob.isValid) return;
  if (st.skillCd > 0) {
    skillMsg(player, "§c[技能] 冷卻 " + (st.skillCd / 20).toFixed(1) + " 秒");
    return;
  }
  const def = SKILLS[mob.typeId];
  const dim = mob.dimension;

  if (def && def.kind === "teleport") {
    let dir = { x: 0, y: 0, z: 1 };
    try { dir = player.getViewDirection(); } catch (err) {}
    let dest = null;
    for (const dist of [16, 12, 8, 4]) {
      const p = {
        x: mob.location.x + dir.x * dist,
        y: mob.location.y + dir.y * dist,
        z: mob.location.z + dir.z * dist
      };
      if (canStand(dim, p.x, p.y, p.z)) {
        dest = p;
        break;
      }
    }
    if (!dest) {
      skillMsg(player, "§7[技能] 前方沒有可傳送的位置");
      return;
    }
    trail(dim, mob.location, dest, "minecraft:basic_smoke_particle");
    try { mob.teleport(dest, { dimension: dim, keepVelocity: false }); } catch (err) {}
    try { player.playSound("mob.endermen.portal", { location: dest }); } catch (err) {}
    st.skillCd = def.cd;
    return;
  }

  if (def && def.kind === "explode") {
    try {
      dim.createExplosion(mob.location, 3, { breaksBlocks: false, causesFire: false });
    } catch (err) {}
    skillMsg(player, "§c[技能] 苦力怕自爆！");
    try { mob.applyDamage(1000, { cause: "entityExplosion" }); } catch (err) {}
    st.skillCd = def.cd;
    return;
  }

  if (def && (def.kind === "bolt" || def.kind === "fire" || def.kind === "beam" || def.kind === "magic")) {
    const target = aimTarget(mob, player, def.range || 16, player.id);
    if (!target) {
      skillMsg(player, "§7[技能] 前方沒有目標");
      return;
    }
    const from = { x: mob.location.x, y: mob.location.y + 1.2, z: mob.location.z };
    const to = { x: target.location.x, y: target.location.y + 0.9, z: target.location.z };
    let particle = "minecraft:basic_crit_particle";
    if (def.kind === "fire") particle = "minecraft:basic_flame_particle";
    else if (def.kind === "magic") particle = "minecraft:basic_smoke_particle";
    trail(dim, from, to, particle);
    applyHit(target, def.dmg || 3, mob, def.effect, def.amp, def.dur, def.knock);
    if (def.sound) {
      try { player.playSound(def.sound, { location: mob.location }); } catch (err) {}
    }
    st.skillCd = def.cd;
    return;
  }

  const range = def && def.range ? def.range : 4.5;
  const target = aimTarget(mob, player, range, player.id);
  if (!target) {
    skillMsg(player, "§7[技能] 太遠了，靠近目標再試");
    return;
  }
  const dmg = def && def.dmg ? def.dmg : (MELEE_DAMAGE[mob.typeId] === undefined ? 3 : MELEE_DAMAGE[mob.typeId]);
  const eff = MELEE_EFFECT[mob.typeId];
  applyHit(target, dmg, mob, eff ? eff[0] : undefined, eff ? eff[1] : 0, eff ? eff[2] : 0, true);
  if (def && def.sound) {
    try { player.playSound(def.sound, { location: mob.location }); } catch (err) {}
  }
  st.skillCd = def && def.cd ? def.cd : 12;
}

// 附身中的普通攻擊（左鍵）：以生物本身的近戰傷害打擊準星前方目標
function meleeAttack(st, preferTarget) {
  if (!st || st.meleeCd > 0) return;
  const player = st.player;
  if (!player || !player.isValid) return;
  const mob = world.getEntity(st.entityId);
  if (!mob || !mob.isValid) return;
  let target = preferTarget;
  if (!target || !target.isValid || target.id === mob.id || target.id === player.id) {
    target = aimTarget(mob, player, 4.5, player.id);
  }
  if (!target) return;
  const dmg = MELEE_DAMAGE[mob.typeId] === undefined ? 3 : MELEE_DAMAGE[mob.typeId];
  if (dmg <= 0) return;
  const eff = MELEE_EFFECT[mob.typeId];
  applyHit(target, dmg, mob, eff ? eff[0] : undefined, eff ? eff[1] : 0, eff ? eff[2] : 0, true);
  st.meleeCd = MELEE_CD_TICKS;
}

// ---------------------------------------------------------------------------
// 書本道具
// ---------------------------------------------------------------------------
export function createPossessionBook(minutes) {
  const def = POSSESSION_BOOKS[minutes];
  if (!def) return null;
  let item;
  try {
    item = new ItemStack("minecraft:book", 1);
  } catch (err) {
    return null;
  }
  try { item.nameTag = def.name; } catch (err) {}
  try {
    item.setLore([
      def.tag,
      "§7手持本書，點擊（攻擊／互動）目標生物即可附身。",
      "§a附身期間：靈魂進入生物體內，像平常一樣走路、跳躍、攻擊",
      "§a飛行生物按住跳躍上升；受到的傷害由生物承受",
      "§b技能：右鍵點方塊／連按兩下跳躍（依生物種類）",
      "§e解除：潛行＋跳躍按住 1 秒",
      "§7期間本體無敵，結束後返回原本的位置",
      "§c✘ 無法附身玩家與 Boss",
      "§8成功附身時消耗本書"
    ]);
  } catch (err) {}
  return item;
}

function readBook(item) {
  if (!item || item.typeId !== "minecraft:book") return null;
  let lore = [];
  try { lore = item.getLore() || []; } catch (err) {}
  for (const key of BOOK_KEYS) {
    if (lore[0] === POSSESSION_BOOKS[key].tag) return POSSESSION_BOOKS[key];
  }
  return null;
}

function mainhand(player) {
  try {
    const eq = player.getComponent("minecraft:equippable");
    if (!eq) return undefined;
    const slot = EquipmentSlot ? EquipmentSlot.Mainhand : "Mainhand";
    return eq.getEquipment(slot);
  } catch (err) {
    return undefined;
  }
}

function consumeBook(player) {
  try {
    const eq = player.getComponent("minecraft:equippable");
    if (!eq) return false;
    const slot = EquipmentSlot ? EquipmentSlot.Mainhand : "Mainhand";
    const item = eq.getEquipment(slot);
    if (!readBook(item)) return false;
    if (item.amount > 1) {
      item.amount = item.amount - 1;
      eq.setEquipment(slot, item);
    } else {
      eq.setEquipment(slot, undefined);
    }
    return true;
  } catch (err) {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 目標檢核
// ---------------------------------------------------------------------------
function isBoss(entity) {
  if (BOSS_IDS.indexOf(entity.typeId) >= 0) return true;
  try {
    if (entity.matches({ families: ["boss"] })) return true;
  } catch (err) {}
  try {
    const tf = entity.getComponent("minecraft:type_family");
    if (tf && typeof tf.hasTypeFamily === "function" && tf.hasTypeFamily("boss")) return true;
  } catch (err) {}
  const name = entity.nameTag || "";
  return /Boss|BOSS|首領|魔王|終界龍|凋靈|遠古守衛者|監守者/.test(name);
}

function healTarget(entity) {
  try {
    const hp = entity.getComponent("minecraft:health");
    if (hp && typeof hp.resetToMaxValue === "function") hp.resetToMaxValue();
  } catch (err) {}
}

function canStand(dim, x, y, z) {
  try {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    const feet = dim.getBlock({ x: bx, y: by, z: bz });
    const head = dim.getBlock({ x: bx, y: by + 1, z: bz });
    if (!feet || !head) return true;
    return !feet.isSolid && !head.isSolid;
  } catch (err) {
    return true;
  }
}

function fmtTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + (s < 10 ? "0" : "") + s;
}

// ---------------------------------------------------------------------------
// 開始／結束附身
// ---------------------------------------------------------------------------
export function startPossession(player, target) {
  if (!player || !player.isValid || !target || !target.isValid) return false;
  const now = Date.now();
  if (now - (guards.get(player.id) || 0) < START_GUARD_MS) return false;
  guards.set(player.id, now);

  if (active.has(player.id)) {
    player.sendMessage("§c[附身] 您已經在附身狀態中，請先解除。");
    return false;
  }

  const def = readBook(mainhand(player));
  if (!def) return false;

  if (target.typeId === "minecraft:player") {
    player.sendMessage("§c[附身] 無法附身其他玩家，本書未消耗。");
    return false;
  }
  if (isBoss(target)) {
    player.sendMessage("§c[附身] Boss 無法被附身，本書未消耗。");
    return false;
  }
  let hp = null;
  try { hp = target.getComponent("minecraft:health"); } catch (err) {}
  if (!hp) {
    player.sendMessage("§c[附身] 此目標不是可附身的生物，本書未消耗。");
    return false;
  }
  if (target.dimension.id !== player.dimension.id) {
    player.sendMessage("§c[附身] 您必須與目標生物在同一個維度，本書未消耗。");
    return false;
  }
  if (!consumeBook(player)) {
    player.sendMessage("§c[附身] 附身之書讀取失敗，本書未消耗。");
    return false;
  }
  healTarget(target);

  const displayName = (target.nameTag && target.nameTag.length > 0) ? target.nameTag : target.typeId;
  const startLoc = { x: player.location.x, y: player.location.y, z: player.location.z };
  let startRot = { x: 0, y: 0 };
  try { startRot = player.getRotation(); } catch (err) {}
  // 記錄「原本的身體」位置，離線／reload 後也能回到原位
  try {
    player.setDynamicProperty("pos_return", JSON.stringify({
      x: startLoc.x, y: startLoc.y, z: startLoc.z,
      dim: player.dimension.id, rx: startRot.x, ry: startRot.y,
      ts: Date.now()
    }));
  } catch (err) {}

  active.set(player.id, {
    player: player,
    playerId: player.id,
    entityId: target.id,
    entityName: displayName,
    endAt: now + def.minutes * 60000,
    combo: 0,
    lastUi: 0,
    flat: { x: 0, z: 1 },
    startLoc: startLoc,
    startDim: player.dimension,
    startRot: { x: startRot.x, y: startRot.y },
    skillCd: 0,
    meleeCd: 0,
    flyer: FLYERS.indexOf(target.typeId) >= 0,
    swimmer: SWIMMERS.indexOf(target.typeId) >= 0,
    prevJump: false,
    lastJumpAt: 0
  });

  // 靈魂進入生物：玩家本體立刻移到生物的位置，之後由生物跟隨玩家
  try {
    let rot = startRot;
    try { rot = target.getRotation(); } catch (err) {}
    player.teleport(target.location, { dimension: target.dimension, rotation: { x: startRot.x, y: rot.y }, keepVelocity: false });
  } catch (err) {}
  applyPossessionEffects(player, active.get(player.id));

  try { player.playSound("random.orb", { pitch: 1.4, volume: 1.0 }); } catch (err) {}
  try { target.dimension.spawnParticle("minecraft:knockback_roar_particle", target.location); } catch (err) {}
  player.sendMessage("§d[附身] 成功附身 §f" + displayName + "§d！持續 §e" + def.minutes + " 分鐘§d。");
  player.sendMessage("§7像平常一樣移動／攻擊即可操控生物｜受到的傷害由生物承受｜建議按 F5 切第三人稱觀看");
  player.sendMessage("§7技能：右鍵點方塊／連按兩下跳躍｜解除：潛行＋跳躍 1 秒 或 聊天輸入「解除附身」");
  return true;
}

function applyPossessionEffects(player, st) {
  if (!player || !st) return;
  try { player.addEffect("invisibility", 60, { amplifier: 0, showParticles: false }); } catch (err) {}
  try { player.addEffect("fire_resistance", 60, { amplifier: 0, showParticles: false }); } catch (err) {}
  if (!hasHurtRedirect) {
    // 無法攔截傷害的版本：退回本體無敵
    try { player.addEffect("resistance", 60, { amplifier: 10, showParticles: false }); } catch (err) {}
  }
  if (st.swimmer) {
    try { player.addEffect("water_breathing", 60, { amplifier: 0, showParticles: false }); } catch (err) {}
    try { player.addEffect("conduit_power", 60, { amplifier: 0, showParticles: false }); } catch (err) {}
  }
}

export function stopPossession(player, reason) {
  if (!player || !player.isValid) return;
  const st = active.get(player.id);
  if (!st) return;
  active.delete(player.id);
  try { player.onScreenDisplay.setActionBar("§a[附身] 已解除"); } catch (err) {}
  for (const e of ["invisibility", "resistance", "water_breathing", "fire_resistance", "conduit_power", "levitation"]) {
    try { player.removeEffect(e); } catch (err) {}
  }

  // 靈魂歸位：傳回附身前記下的身體位置與視角
  if (st.startLoc) {
    try {
      player.teleport(st.startLoc, { dimension: st.startDim, keepVelocity: false });
      try { player.setRotation(st.startRot); } catch (err2) {}
    } catch (err) {}
  }
  try { player.addEffect("slow_falling", 100, { showParticles: false }); } catch (err) {}
  try { player.setDynamicProperty("pos_return", undefined); } catch (err) {}
  try { player.sendMessage("§e[附身] 已解除附身（" + reason + "），已返回原本的身體。"); } catch (err) {}
}

// ---------------------------------------------------------------------------
// 每 tick 控制
// ---------------------------------------------------------------------------
function tick() {
  if (active.size === 0) return;
  const now = Date.now();
  for (const st of Array.from(active.values())) {
    const player = st.player;
    if (!player || !player.isValid) {
      active.delete(st.playerId);
      continue;
    }
    if (now >= st.endAt) {
      stopPossession(player, "時間到");
      continue;
    }
    const entity = world.getEntity(st.entityId);
    if (!entity || !entity.isValid) {
      stopPossession(player, "目標已消失");
      continue;
    }
    if (st.skillCd > 0) st.skillCd -= 1;

    let mv = { x: 0, y: 0 };
    try { mv = player.inputInfo.getMovementVector(); } catch (err) {}
    let jump = false;
    let sneak = false;
    try {
      jump = player.inputInfo.getButtonState(mc.InputButton.Jump) === mc.ButtonState.Pressed;
    } catch (err) {
      try { jump = !!player.isJumping; } catch (err2) {}
    }
    try {
      sneak = player.inputInfo.getButtonState(mc.InputButton.Sneak) === mc.ButtonState.Pressed;
    } catch (err) {
      try { sneak = !!player.isSneaking; } catch (err2) {}
    }

    if (jump && sneak) {
      st.combo = st.combo + 1;
      if (st.combo >= RELEASE_COMBO_TICKS) {
        stopPossession(player, "手動解除");
        continue;
      }
    } else {
      st.combo = 0;
    }

    // 技能觸發：快速連按兩次跳躍
    if (jump && !st.prevJump) {
      const tapNow = Date.now();
      if (tapNow - (st.lastJumpAt || 0) < DOUBLE_TAP_MS) {
        st.lastJumpAt = 0;
        useSkill(st);
        if (!active.has(player.id)) continue;
      } else {
        st.lastJumpAt = tapNow;
      }
    }
    st.prevJump = jump;

    if (st.meleeCd > 0) st.meleeCd -= 1;

    // 真正附身：玩家（隱形的靈魂）自由移動，生物身體每 tick 精準跟隨玩家的位置與視角
    let rot = { x: 0, y: 0 };
    try { rot = player.getRotation(); } catch (err) {}
    try {
      entity.teleport(player.location, {
        dimension: player.dimension,
        rotation: { x: rot.x, y: rot.y },
        keepVelocity: false
      });
    } catch (err) {
      stopPossession(player, "目標無法移動");
      continue;
    }

    // 飛行生物：按住跳躍上升，否則緩降
    if (st.flyer) {
      if (jump && !sneak) {
        try { player.addEffect("levitation", 3, { amplifier: 2, showParticles: false }); } catch (err) {}
      } else {
        try { player.removeEffect("levitation"); } catch (err) {}
        try { player.addEffect("slow_falling", 5, { amplifier: 0, showParticles: false }); } catch (err) {}
      }
    }

    if (now - st.lastUi >= 500) {
      st.lastUi = now;
      let hpText = "";
      try {
        const hp = entity.getComponent("minecraft:health");
        if (hp) hpText = " §7｜§c❤ " + Math.ceil(hp.currentValue) + "/" + Math.ceil(hp.effectiveMax);
      } catch (err) {}
      try {
        player.onScreenDisplay.setActionBar(
          "§d附身：§f" + st.entityName + hpText + " §7｜§e" + fmtTime(st.endAt - now) + " §7｜§b技能:右鍵/雙擊跳 §7｜§c解除:潛行+跳躍"
        );
      } catch (err) {}
      applyPossessionEffects(player, st);
    }
  }
}

// ---------------------------------------------------------------------------
// 事件註冊（只註冊一次）
// ---------------------------------------------------------------------------
export function initPossessionEngine() {
  if (started) return;
  started = true;

  // 攻擊觸發：優先攔截傷害（若版本支援 beforeEvents.entityHurt 就不會打到目標）
  try {
    if (world.beforeEvents && world.beforeEvents.entityHurt) {
      hasHurtRedirect = true;
      world.beforeEvents.entityHurt.subscribe((ev) => {
        try {
          const src = ev.damageSource ? ev.damageSource.damagingEntity : undefined;
          const hurt = ev.hurtEntity;
          // 附身期間：打在玩家（靈魂）身上的傷害，轉由被附身的生物承受
          if (hurt && active.has(hurt.id)) {
            try { ev.cancel = true; } catch (err) {}
            const st = active.get(hurt.id);
            const amount = ev.damage || 0;
            const cause = ev.damageSource ? ev.damageSource.cause : undefined;
            const fromHost = src && src.id === st.entityId;
            if (amount > 0 && !fromHost && cause !== "fall" && cause !== "suffocation" && cause !== "entityCramming") {
              system.run(() => {
                const mob = world.getEntity(st.entityId);
                if (!mob || !mob.isValid) return;
                try {
                  if (src && src.isValid) mob.applyDamage(amount, { cause: "entityAttack", damagingEntity: src });
                  else mob.applyDamage(amount);
                } catch (err) {
                  try { mob.applyDamage(amount); } catch (err2) {}
                }
              });
            }
            return;
          }
          // 被附身的生物：環境傷害（卡牆窒息、摔落）由玩家移動造成，不計算
          if (hurt) {
            for (const st of active.values()) {
              if (st.entityId !== hurt.id) continue;
              const cause = ev.damageSource ? ev.damageSource.cause : undefined;
              if (cause === "suffocation" || cause === "fall" || cause === "entityCramming") {
                try { ev.cancel = true; } catch (err) {}
                return;
              }
              if (src && active.has(src.id) && active.get(src.id) === st) {
                try { ev.cancel = true; } catch (err) {}
                return;
              }
            }
          }
          // 附身期間：玩家本體的原始攻擊不算，改用生物的近戰傷害
          if (src && src.typeId === "minecraft:player" && active.has(src.id)) {
            try { ev.cancel = true; } catch (err) {}
            const st = active.get(src.id);
            system.run(() => meleeAttack(st, hurt));
            return;
          }
          if (!src || src.typeId !== "minecraft:player") return;
          if (!readBook(mainhand(src))) return;
          const target = ev.hurtEntity;
          if (!target) return;
          try { ev.cancel = true; } catch (err) {}
          system.run(() => startPossession(src, target));
        } catch (err) {}
      });
    }
  } catch (err) {}

  world.afterEvents.entityHitEntity.subscribe((ev) => {
    const player = ev.damagingEntity;
    if (!player || player.typeId !== "minecraft:player") return;
    // 附身中左鍵打到東西（含打到自己附身的生物）＝ 生物近戰攻擊準星前方目標
    if (active.has(player.id)) {
      const st = active.get(player.id);
      system.run(() => meleeAttack(st, ev.hitEntity));
      return;
    }
    if (!readBook(mainhand(player))) return;
    const target = ev.hitEntity;
    if (!target) return;
    system.run(() => startPossession(player, target));
  });

  // 互動觸發（右鍵／互動鍵）：取消原始互動（村民交易、餵食等），改為附身
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    try {
      const item = ev.beforeItemStack || ev.itemStack;
      if (!readBook(item)) return;
      const target = ev.target;
      const player = ev.player;
      if (!target || !player) return;
      try { ev.cancel = true; } catch (err) {}
      system.run(() => startPossession(player, target));
    } catch (err) {}
  });

  // 右鍵（使用鍵）點方塊 = 使用生物技能
  if (world.beforeEvents && world.beforeEvents.playerInteractWithBlock) {
    world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
      try {
        const p = ev.player;
        if (!p || !active.has(p.id)) return;
        if (ev.isFirstEvent === false) return;
        try { ev.cancel = true; } catch (err) {}
        const st = active.get(p.id);
        system.run(() => useSkill(st));
      } catch (err) {}
    });
  }

  // 聊天解除／技能（若此版本沒有 chatSend 事件則自動跳過）
  const chatBefore = world.beforeEvents ? world.beforeEvents.chatSend : undefined;
  const chatAfter = world.afterEvents ? world.afterEvents.chatSend : undefined;
  const onChat = (ev, canCancel) => {
    try {
      if (!ev.sender || !active.has(ev.sender.id)) return;
      const msg = (ev.message || "").trim();
      if (msg === "技能" || msg === "skill") {
        if (canCancel) { try { ev.cancel = true; } catch (err) {} }
        const st = active.get(ev.sender.id);
        system.run(() => useSkill(st));
        return;
      }
      if (msg === "解除附身" || msg === "!解除" || msg === "unpos") {
        if (canCancel) { try { ev.cancel = true; } catch (err) {} }
        const player = ev.sender;
        system.run(() => stopPossession(player, "手動解除"));
      }
    } catch (err) {}
  };
  if (chatBefore) chatBefore.subscribe((ev) => onChat(ev, true));
  else if (chatAfter) chatAfter.subscribe((ev) => onChat(ev, false));

  world.afterEvents.entityDie.subscribe((ev) => {
    const dead = ev.deadEntity;
    if (!dead) return;
    if (dead.typeId === "minecraft:player" && active.has(dead.id)) {
      active.delete(dead.id);
      return;
    }
    for (const st of Array.from(active.values())) {
      if (st.entityId === dead.id) stopPossession(st.player, "附身目標死亡");
    }
  });

  world.afterEvents.playerLeave.subscribe((ev) => {
    if (ev.playerId) active.delete(ev.playerId);
  });

  world.afterEvents.playerSpawn.subscribe((ev) => {
    const p = ev.player;
    if (active.has(p.id)) stopPossession(p, "重新登入");
    let raw;
    try { raw = p.getDynamicProperty("pos_return"); } catch (err) {}
    if (typeof raw !== "string") return;
    try { p.setDynamicProperty("pos_return", undefined); } catch (err) {}
    if (!ev.initialSpawn) return;
    try {
      const d = JSON.parse(raw);
      if (!d.ts || Date.now() - d.ts > 1800000) return;
      const dim = world.getDimension(d.dim);
      p.teleport({ x: d.x, y: d.y, z: d.z }, { dimension: dim, keepVelocity: false });
      try { p.setRotation({ x: d.rx, y: d.ry }); } catch (err2) {}
      try { p.removeEffect("invisibility"); } catch (err2) {}
      try { p.removeEffect("resistance"); } catch (err2) {}
      try { p.removeEffect("water_breathing"); } catch (err2) {}
      p.sendMessage("§e[附身] 偵測到未完成的附身，已返回原本的身體。");
    } catch (err) {}
  });

  system.runInterval(tick, 1);
}

try {
  initPossessionEngine();
} catch (err) {
  // 事件 API 不相容時只停用附身功能，不要讓整個 main.js 載入失敗。
  console.warn("[Possession] 初始化失敗（已跳過，不影響其他模組）: " + err);
}
