import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";
import { findOverlappingWard, getActiveWardsDebug } from "./mushroom_ward.js";
import { giveItemSafely } from "./economy_market.js";

const { world, system, ItemStack, EntityDamageCause, EquipmentSlot } = mc;
const { ActionFormData, ModalFormData } = mui;

// ============================================================================
// 🤖 主人 專屬 · 零 Token 全自動戰神 AI 夥伴系統 (v2.0 狂暴強化版)
//
// 專屬權限鎖定：
// - 僅限帳號「主人 / 主人」一人可使用，其他玩家完全無法召喚或操作。
//
// 四大核心強化 (100% 本地演算法，0 Token 消耗)：
// 1. 【⚡ 戰神級範圍秒怪與屠龍引擎】
//    - 32 格全向索敵雷達，支援所有原版與三大冒險模組 (Abyssal Ascent / Tempered in Flame / More Simple Structures) 怪物與 Boss。
//    - 每 0.2 秒 (4 ticks) 發動多目標雷霆斬擊，同時轟擊最多 5 隻敵人，對一般怪物造成 120 點破甲真傷 (瞬間秒殺)，對終界龍/Boss 造成超高頻率爆發傷害 (每秒 225+ DPS)。
//    - 自動攔截消除龍息火球、毒雲、苦力怕自爆與遠程投射物，並為主人常駐抗性 II、生命回復 II 與防火護盾。
//    - 36 格內所有戰利品掉落物與經驗球全自動瞬間吸附至主人身上。
// 2. 【🪓 12格全自動連根砍樹 ＋ 礦脈連採引擎 (v3.7 起預設關閉，需手動「ai挖礦」開啟)】
//    - 只要走在樹林或礦坑，自動掃描周圍 12 格內的原木與各類礦石（含深板岩礦、遠古遺骸、超凡生態與模組礦石）。
//    - 每 0.2 秒連採最多 8 格原木或礦石，整棵大樹 0.5 秒瞬間砍完並自動清理懸空樹葉，所有木材與礦物 100% 直接存入主人背包！
//    - 智慧防拆屋保護：自動避開蘑菇結界與連接木板/玻璃/家具的人工房屋原木柱，絕不誤拆建築。
// 3. 【🐉 AltoClef 全自動打贏終界龍】
//    - 自動破除黑曜石柱鐵柵欄 ➔ 遠程光束瞬爆全部終界水晶 ➔ 空中預判狙擊 + 棲息貼臉爆發連段秒殺終界龍。
// 4. 【🏗️ Baritone 藍圖逐塊自動蓋房】
//    - 4 大藍圖（7x7 景觀木屋、5x5 石磚箭塔、5x5 終界屠龍黑曜石掩體、7x7 溫室農田），高速逐層建造並支援一鍵撤銷。
// ============================================================================

const activeBots = new Map();
const lastBuildRecords = new Map();

// 召喚失敗次數（診斷用）。鐵巨人需要 2×3×2 空間，礦坑/水裡常生成失敗。
let aiSpawnFailures = 0;
const aiSpawnFailAt = new Map(); // playerId -> 上次生成失敗時間（失敗後退避）

// 記住主人上次的「自動採集」設定（跨登入、跨重啟），避免每次登入都被強制關閉
const AI_HARVEST_PREF_KEY = "ia:ai_auto_harvest_pref";

function saveAutoHarvestPref(enabled) {
  try {
    world.setDynamicProperty(AI_HARVEST_PREF_KEY, enabled ? 1 : 0);
  } catch (_) {}
}

function loadAutoHarvestPref() {
  try {
    return world.getDynamicProperty(AI_HARVEST_PREF_KEY) === 1;
  } catch (_) {
    return false;
  }
}

// 記住主人上次的「AI 模式」：1 = 自由活動，0 = 貼身護衛（跨登入、跨重啟）
const AI_FREE_ROAM_PREF_KEY = "ia:ai_free_roam_pref";

function saveFreeRoamPref(enabled) {
  try {
    world.setDynamicProperty(AI_FREE_ROAM_PREF_KEY, enabled ? 1 : 0);
  } catch (_) {}
}

function loadFreeRoamPref() {
  try {
    return world.getDynamicProperty(AI_FREE_ROAM_PREF_KEY) === 1;
  } catch (_) {
    return false;
  }
}

// 遠端支援其他玩家的任務類型（只有 主人 能指派）
const ASSIST_TASK_LABELS = {
  GUARD: "護衛打怪",
  HEAL: "護衛＋補血增益",
  HARVEST: "護衛＋砍樹挖礦"
};
const ASSIST_TASK_ORDER = ["GUARD", "HEAL", "HARVEST"];

// 嚴格驗證是否為唯一授權主人：主人 (相容 globalThis.__WJ.owner 與 globalThis.__WJ.owner)
export function isAuthorizedAiOwner(player) {
  if (!player || !player.isValid) return false;
  const cleanName = String(player.name || "").toLowerCase().replace(/\s+/g, "");
  return cleanName === globalThis.__WJ.owner;
}

function rejectUnauthorized(player) {
  if (!player || !player.isValid) return;
  player.sendMessage("§c🔒 [權限拒絕] 此全自動戰神 AI 夥伴為 §e主人§c 專屬綁定系統，其他帳號無法使用！");
  try {
    player.playSound("note.bass", { volume: 1.0, pitch: 0.7 });
  } catch (_) {}
}

// 判斷實體是否為敵對怪物或 Boss (全面涵蓋原版與所有安裝模組)
function isHostileMob(entity) {
  if (!entity || !entity.isValid) return false;
  if (entity.typeId === "minecraft:player") return false;
  try {
    if (entity.hasTag && entity.hasTag("ai_companion_bot")) return false;
  } catch (_) {}

  const t = entity.typeId.toLowerCase();
  const safeList = [
    "minecraft:iron_golem", "minecraft:snow_golem", "minecraft:allay",
    "minecraft:villager", "minecraft:wandering_trader", "minecraft:armor_stand",
    "minecraft:item", "minecraft:xp_orb", "ia:", "minecraft:boat", "minecraft:chest_boat",
    "minecraft:minecart", "minecraft:tnt", "minecraft:arrow", "minecraft:trident",
    "minecraft:horse", "minecraft:donkey", "minecraft:mule", "minecraft:wolf", "minecraft:cat",
    "minecraft:cow", "minecraft:pig", "minecraft:sheep", "minecraft:chicken", "minecraft:bee",
    "minecraft:rabbit", "minecraft:fox", "minecraft:panda", "minecraft:parrot", "minecraft:turtle",
    "minecraft:dolphin", "minecraft:squid", "minecraft:glow_squid", "minecraft:axolotl",
    "minecraft:camel", "minecraft:sniffer", "minecraft:armadillo", "minecraft:strider",
    "minecraft:Painting", "minecraft:leash_knot", "minecraft:ender_crystal"
  ];
  if (safeList.some(k => t.includes(k.toLowerCase()))) return false;

  try {
    if (
      entity.matches({ families: ["monster"] }) ||
      entity.matches({ families: ["hostile"] }) ||
      entity.matches({ families: ["undead"] }) ||
      entity.matches({ families: ["arthropod"] }) ||
      entity.matches({ families: ["illager"] }) ||
      entity.matches({ families: ["boss"] })
    ) {
      return true;
    }
  } catch (_) {}

  const hostileKeywords = [
    "zombie", "skeleton", "creeper", "spider", "enderman", "witch", "slime",
    "phantom", "pillager", "vindicator", "evoker", "ravager", "drowned",
    "husk", "stray", "bogged", "breeze", "silverfish", "endermite", "guardian",
    "warden", "wither", "dragon", "mummy", "pharaoh", "cyclord", "inferno",
    "assalter", "necropser", "golem_astral", "astral_golem", "basilisk", "wyvern",
    "shulk", "blaze", "ghast", "magma", "piglin", "hoglin", "zoglin", "vex",
    "creaking", "guritavoid", "void_pope", "fleshy_mess", "mech_of_mutation",
    "decayed", "queen_spider", "lurker", "dweller", "hollowmen", "voidcaller", "spectre",
    "abyssal_ascent:", "tempered_in_flame:", "wypnt_mss:"
  ];
  return hostileKeywords.some(k => t.includes(k));
}

function isBossMob(entity) {
  if (!entity || !entity.isValid) return false;
  const t = entity.typeId.toLowerCase();
  return (
    t.includes("ender_dragon") ||
    t.includes("wither") ||
    t.includes("warden") ||
    t.includes("elder_guardian") ||
    t.includes("astral_golem") ||
    t.includes("wyvern") ||
    t.includes("basilisk") ||
    t.includes("final_skeleton") ||
    t.includes("void_pope") ||
    t.includes("guritavoid") ||
    t.includes("inferno") ||
    t.includes("cyclord") ||
    t.includes("magma_golem") ||
    t.includes("mech_of_mutation") ||
    t.includes("necropser") ||
    t.includes("assalter") ||
    t.includes("fleshy_mess") ||
    t.includes("queen_spider") ||
    t.includes("pharaoh")
  );
}

// 強制對目標造成破甲傷害 (同時觸發 applyDamage 歸屬主人 + 直接扣減生命組件突破無敵幀)
function dealTrueDamageToMob(mob, damageAmount, ownerPlayer) {
  if (!mob || !mob.isValid) return false;
  let killed = false;

  let beforeHp = null;
  let hpComp = null;
  try {
    hpComp = mob.getComponent("minecraft:health");
    if (hpComp) {
      beforeHp = hpComp.currentValue;
    }
  } catch (_) {}

  // 1. 先以主人名義呼叫 applyDamage (觸發掉落物、經驗與全服首領討伐捷報)
  let applied = false;
  try {
    applied = mob.applyDamage(damageAmount, {
      cause: EntityDamageCause.entityAttack,
      damagingEntity: ownerPlayer
    });
  } catch (_) {}

  // 2. 檢查血量是否確實扣除；若因無敵幀或特殊碰撞箱未扣血，直接扣減 health 組件
  try {
    if (hpComp && mob.isValid && beforeHp !== null) {
      const afterHp = hpComp.currentValue;
      const actualDrop = beforeHp - afterHp;
      if (!applied || actualDrop < damageAmount * 0.5) {
        const targetNewHp = beforeHp - damageAmount;
        if (targetNewHp <= 0) {
          try {
            mob.applyDamage(9999, {
              cause: EntityDamageCause.override,
              damagingEntity: ownerPlayer
            });
          } catch (_) {}
          if (mob.isValid) {
            try { mob.kill(); } catch (_) {}
          }
          killed = true;
        } else {
          hpComp.setCurrentValue(targetNewHp);
        }
      } else if (afterHp <= 0) {
        killed = true;
      }
    }
  } catch (_) {}

  return killed;
}

// 安全執行維度指令
function runCmd(dim, cmd) {
  try {
    return dim.runCommand(cmd);
  } catch (_) {
    try {
      return dim.runCommandAsync(cmd);
    } catch (__) {}
  }
}

// ============================================================================
// 🧱 v3.6 方塊破壞／清除核心引擎（挖礦與整地真正生效的關鍵）
//
// 舊版只用 dim.runCommand("setblock ... air")，只要指令因為權限、區塊載入、
// 版本 API 差異而失敗，就會被 try/catch 靜默吞掉 —— 玩家看到「進度 100%」
// 但世界裡一格都沒被挖掉。這裡改成：
//   1. 先用原生 Script API（dim.setBlockType / Block.setType）直接改寫方塊，
//      這條路徑不需要指令權限，成功率最高。
//   2. 失敗才退回 setblock 指令。
//   3. 每一次呼叫都回傳「是否真的清掉方塊」，讓上層能統計真實成果並顯示。
// ============================================================================
const blockEditStats = { api: 0, cmd: 0, fail: 0, unloaded: 0, silent: 0, lastError: "" };

function noteBlockEditError(err) {
  blockEditStats.fail++;
  const msg = String((err && err.message) || err || "unknown");
  if (msg !== blockEditStats.lastError) {
    blockEditStats.lastError = msg;
    try {
      console.warn(`[AiCompanionBot] [BLOCK_EDIT_FAIL] ${msg}`);
    } catch (_) {}
  }
}

// 這些方塊含有物品或重要資料，整地時一律保留，避免把倉庫與機器整台削掉
const FLATTEN_PROTECTED_BLOCKS = new Set([
  "minecraft:chest", "minecraft:trapped_chest", "minecraft:barrel", "minecraft:ender_chest",
  "minecraft:shulker_box", "minecraft:undyed_shulker_box", "minecraft:furnace",
  "minecraft:lit_furnace", "minecraft:blast_furnace", "minecraft:lit_blast_furnace",
  "minecraft:smoker", "minecraft:lit_smoker", "minecraft:hopper", "minecraft:dispenser",
  "minecraft:dropper", "minecraft:brewing_stand", "minecraft:beacon", "minecraft:mob_spawner",
  "minecraft:enchanting_table", "minecraft:anvil", "minecraft:bed", "minecraft:jukebox",
  "minecraft:decorated_pot", "minecraft:crafter", "minecraft:lectern", "minecraft:campfire",
  "minecraft:soul_campfire", "minecraft:structure_block", "minecraft:command_block",
  "minecraft:repeating_command_block", "minecraft:chain_command_block"
]);

function isProtectedFromFlatten(typeId) {
  const t = String(typeId || "").toLowerCase();
  return FLATTEN_PROTECTED_BLOCKS.has(t.includes(":") ? t : `minecraft:${t}`);
}

// 把方塊 id 正規化成 minecraft:xxx（去掉狀態字串與空白），用於驗證比對
function normalizeBlockId(rawId) {
  const s = String(rawId || "").trim().toLowerCase().replace(/\s+/g, "");
  const base = s.split("[")[0];
  if (!base) return "";
  return base.includes(":") ? base : `minecraft:${base}`;
}

function blockIdHasStates(rawId) {
  return String(rawId || "").includes("[");
}

// 直接設定方塊（優先 Script API，其次指令）；每一條路徑都會讀回驗證，
// 避免「指令回報成功但世界沒變」這種靜默失敗。
// 支援 `block ["state"=x]` 這種帶狀態字串（藍圖會用到）。
function setBlockHard(dim, x, y, z, typeId) {
  const pos = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
  const wanted = String(typeId || "").trim();
  const baseId = normalizeBlockId(wanted);
  const withStates = blockIdHasStates(wanted);
  if (!baseId) return false;

  // 1) 無狀態時優先用原生 Script API（最快、不依賴指令權限）
  if (!withStates) {
    try {
      dim.setBlockType(pos, baseId);
      const after = dim.getBlock(pos);
      if (after && normalizeBlockId(after.typeId) === baseId) return true;
      blockEditStats.silent++;
    } catch (err) {
      noteBlockEditError(err);
    }
  }

  // 2) 指令路徑：帶狀態時必須走這裡（保留完整狀態字串）
  try {
    const cmdId = withStates ? wanted.replace(/^minecraft:/i, "") : baseId.replace(/^minecraft:/i, "");
    dim.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} ${cmdId}`);
    const after = dim.getBlock(pos);
    if (after && normalizeBlockId(after.typeId) === baseId) return true;
    blockEditStats.silent++;
  } catch (err) {
    noteBlockEditError(err);
  }

  // 3) Block 物件後備（僅無狀態）
  if (!withStates) {
    try {
      const b = dim.getBlock(pos);
      if (b) {
        b.setType(baseId);
        const after = dim.getBlock(pos);
        if (after && normalizeBlockId(after.typeId) === baseId) return true;
      }
    } catch (err) {
      noteBlockEditError(err);
    }
  }
  return false;
}

// 把單一方塊變成空氣。
// 回傳：1 = 這次真的清掉了一個固體方塊｜0 = 本來就是空氣／區塊未載入｜
//       2 = 貴重方塊（箱子、熔爐、生怪磚…）被保護跳過｜-1 = 失敗
// 注意：每條路徑都會「讀回方塊」確認真的變成空氣才算成功（1），
// 這樣上層統計到的數字＝世界裡真正被挖掉的格數。
function breakBlockAt(dim, x, y, z, protect = false) {
  const pos = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
  let block = null;
  try {
    block = dim.getBlock(pos);
  } catch (err) {
    noteBlockEditError(err);
    return -1;
  }
  if (!block) {
    blockEditStats.unloaded++;
    return 0;
  }
  if (block.isAir) return 0;
  if (protect && isProtectedFromFlatten(block.typeId)) return 2;

  // 1) 原生 Script API
  try {
    dim.setBlockType(pos, "minecraft:air");
    const after = dim.getBlock(pos);
    if (!after || after.isAir) {
      blockEditStats.api++;
      return 1;
    }
    blockEditStats.silent++;
  } catch (err) {
    noteBlockEditError(err);
  }

  // 2) setblock 指令後備
  try {
    dim.runCommand(`setblock ${pos.x} ${pos.y} ${pos.z} air`);
    const after = dim.getBlock(pos);
    if (!after || after.isAir) {
      blockEditStats.cmd++;
      return 1;
    }
    blockEditStats.silent++;
  } catch (err) {
    noteBlockEditError(err);
  }
  return -1;
}

// 整地專用清除：保留箱子類方塊
function clearBlockForFlatten(dim, x, y, z) {
  return breakBlockAt(dim, x, y, z, true);
}

// 挖出一個方形空間（用於託管時開路、整地下挖），回傳實際清掉的方塊數
function digBox(dim, x1, y1, z1, x2, y2, z2, budget, protect = false) {
  let cleared = 0;
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  const minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let y = minY; y <= maxY; y++) {
        if (budget && budget.left <= 0) return cleared;
        if (budget) budget.left--;
        const r = breakBlockAt(dim, x, y, z, protect);
        if (r === 1) cleared++;
      }
    }
  }
  return cleared;
}

// 安全生成粒子
function safeParticle(dim, particleId, loc) {
  try {
    dim.spawnParticle(particleId, loc);
  } catch (_) {}
}

// 繪製兩點之間的粒子光束軌跡
function drawParticleBeam(dim, fromLoc, toLoc, particleId = "minecraft:endrod", stepDist = 1.4) {
  try {
    const dx = toLoc.x - fromLoc.x;
    const dy = toLoc.y - fromLoc.y;
    const dz = toLoc.z - fromLoc.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.1) return;
    const steps = Math.min(35, Math.max(2, Math.floor(dist / stepDist)));
    for (let i = 1; i <= steps; i++) {
      const ratio = i / steps;
      safeParticle(dim, particleId, {
        x: fromLoc.x + dx * ratio,
        y: fromLoc.y + dy * ratio,
        z: fromLoc.z + dz * ratio
      });
    }
  } catch (_) {}
}

function calcRotationTo(fromLoc, toLoc) {
  const dx = toLoc.x - fromLoc.x;
  const dy = toLoc.y - fromLoc.y;
  const dz = toLoc.z - fromLoc.z;
  const horiz = Math.hypot(dx, dz);
  const yaw = -Math.atan2(dx, dz) * (180 / Math.PI);
  const pitch = -Math.atan2(dy, Math.max(0.01, horiz)) * (180 / Math.PI);
  return { x: pitch, y: yaw };
}

function moveBotToward(botEntity, targetLoc, speed = 0.85, stopDist = 2.0) {
  if (!botEntity || !botEntity.isValid) return;
  try {
    const pos = botEntity.location;
    const dim = botEntity.dimension;
    const dx = targetLoc.x - pos.x;
    const dy = targetLoc.y - pos.y;
    const dz = targetLoc.z - pos.z;
    const horizDist = Math.hypot(dx, dz);
    const rot = calcRotationTo(pos, targetLoc);

    try {
      botEntity.setRotation(rot);
    } catch (_) {}

    if (horizDist <= stopDist && Math.abs(dy) <= 3.0) {
      return;
    }

    if (horizDist > 28 || Math.abs(dy) > 16) {
      botEntity.teleport(
        {
          x: targetLoc.x - (dx / Math.max(1, horizDist)) * 1.8,
          y: targetLoc.y,
          z: targetLoc.z - (dz / Math.max(1, horizDist)) * 1.8
        },
        { dimension: dim, rotation: rot }
      );
      safeParticle(dim, "minecraft:portal_directional", botEntity.location);
      return;
    }

    const stepX = (dx / Math.max(0.1, horizDist)) * Math.min(speed * 2.4, horizDist);
    const stepZ = (dz / Math.max(0.1, horizDist)) * Math.min(speed * 2.4, horizDist);
    let nextX = pos.x + stepX;
    let nextZ = pos.z + stepZ;
    let nextY = pos.y;

    try {
      const frontBlock = dim.getBlock({ x: Math.floor(nextX), y: Math.floor(pos.y), z: Math.floor(nextZ) });
      const upBlock = dim.getBlock({ x: Math.floor(nextX), y: Math.floor(pos.y) + 1, z: Math.floor(nextZ) });
      const downBlock = dim.getBlock({ x: Math.floor(nextX), y: Math.floor(pos.y) - 1, z: Math.floor(nextZ) });
      if (frontBlock && !frontBlock.isAir && !frontBlock.isLiquid) {
        if (!upBlock || upBlock.isAir) {
          nextY = Math.floor(pos.y) + 1;
        } else {
          nextY = targetLoc.y;
        }
      } else if (downBlock && downBlock.isAir && dy <= 0) {
        nextY = Math.max(targetLoc.y, pos.y - 0.6);
      }
    } catch (_) {}

    botEntity.teleport({ x: nextX, y: nextY, z: nextZ }, { dimension: dim, rotation: rot });
  } catch (_) {}
}

// 自動把周圍戰利品與經驗球吸附到主人腳下，並賦予主人戰鬥護盾
function vacuumLootAndProtectOwner(player, dim, centerLoc, currentTick) {
  if (!player || !player.isValid || !dim) return;

  // 1. 吸附 36 格內掉落物與經驗球
  // 2026-11-09：其他玩家 6 格內的掉落物不吸（以前會把別人掉的東西吸到主人腳下，看起來像「莫名消失」）
  try {
    const others = [];
    try { for (const q of world.getAllPlayers()) if (q.id !== player.id && q.dimension.id === dim.id) others.push(q.location); } catch (_) {}
    const nearOther = (l) => others.some((o) => Math.hypot(l.x - o.x, l.y - o.y, l.z - o.z) <= 6);
    const items = dim.getEntities({ location: centerLoc, maxDistance: 36, type: "minecraft:item" });
    for (const it of items) {
      if (it && it.isValid && !nearOther(it.location)) {
        const d = Math.hypot(it.location.x - player.location.x, it.location.z - player.location.z);
        if (d > 1.8) {
          it.teleport(player.location, { dimension: dim });
        }
      }
    }
    const orbs = dim.getEntities({ location: centerLoc, maxDistance: 36, type: "minecraft:xp_orb" });
    for (const orb of orbs) {
      if (orb && orb.isValid) {
        orb.teleport(player.location, { dimension: dim });
      }
    }
  } catch (_) {}

  // 2. 每 40 ticks (2秒) 為 主人 續期戰神守護 Buff (抗性 II + 生命回復 II + 防火)
  if (currentTick % 40 === 0) {
    try {
      player.addEffect("resistance", 100, { amplifier: 1, showParticles: false });
      player.addEffect("regeneration", 100, { amplifier: 1, showParticles: false });
      player.addEffect("fire_resistance", 100, { amplifier: 0, showParticles: false });
    } catch (_) {}
  }
}

// ============================================================================
// 1. 生成 / 取得 / 召回 AI 機器人實體 (預設開啟自動砍樹與挖礦！)
// ============================================================================

export function getOrSpawnAiBot(player, initialMode = null) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return null;
  }

  let state = activeBots.get(player.id);
  if (state && state.entity && state.entity.isValid) {
    if (state.entity.dimension.id !== player.dimension.id) {
      try {
        state.entity.teleport(player.location, { dimension: player.dimension });
      } catch (_) {}
    }
    if (initialMode) {
      state.mode = initialMode;
      updateBotNameTag(state);
    }
    return state;
  }

  // 2026-11-08：生成失敗後 5 秒內不再重試（以前每 0.5 秒重試一次，36 秒刷了 72 次生成＋summon 指令）
  const lastFail = aiSpawnFailAt.get(player.id) || 0;
  if (Date.now() - lastFail < 5000) return null;

  // 先檢查場上是否已有之前生成的同名標籤 AI 實體 (例如熱重載後跑到別的維度)
  const dim = player.dimension;
  let botEntity = null;
  try {
    for (const dName of ["overworld", "nether", "the_end"]) {
      const d = world.getDimension(dName);
      if (!d) continue;
      const existing = d.getEntities({ tags: ["ai_companion_bot"] });
      if (existing && existing.length > 0 && existing[0].isValid) {
        botEntity = existing[0];
        break;
      }
    }
    if (botEntity && botEntity.dimension.id !== dim.id) {
      botEntity.teleport(player.location, { dimension: dim });
    }
  } catch (_) {}

  // 鐵巨人至少需要 2×3×2 的空間；玩家常站在 2 格高的礦坑／水裡，單點生成一定失敗。
  // 這裡改成多個候選座標 + summon 指令後備；全部失敗就明確回報，不再讓選單假裝成功。
  const baseX = Math.floor(player.location.x);
  const baseY = Math.floor(player.location.y);
  const baseZ = Math.floor(player.location.z);
  const candidates = [
    { x: baseX + 1.5, y: baseY, z: baseZ + 1.5 },
    { x: baseX - 1.5, y: baseY, z: baseZ - 1.5 },
    { x: baseX + 1.5, y: baseY, z: baseZ - 1.5 },
    { x: baseX - 1.5, y: baseY, z: baseZ + 1.5 },
    { x: baseX + 1.5, y: baseY + 1, z: baseZ + 1.5 },
    { x: baseX - 1.5, y: baseY + 1, z: baseZ - 1.5 }
  ];
  let spawnLoc = candidates[0];

  if (!botEntity) {
    for (const cand of candidates) {
      try {
        // 確保區塊已載入再生成，避免 LocationInUnloadedChunkError
        const chk = dim.getBlock({
          x: Math.floor(cand.x),
          y: Math.max(-60, Math.min(310, Math.floor(cand.y))),
          z: Math.floor(cand.z)
        });
        if (!chk) continue;
        botEntity = dim.spawnEntity("minecraft:iron_golem", cand);
        if (botEntity && botEntity.isValid) {
          spawnLoc = cand;
          break;
        }
      } catch (_) {
        botEntity = null;
      }
    }
  }

  // 後備路徑：spawnEntity 被空間／碰撞阻擋時，改用 summon 指令再從附近找回實體。
  // 只嘗試一次，避免 summon 成功但找不到實體時連環生成一堆野生鐵巨人。
  if (!botEntity) {
    const cand = candidates[0];
    try {
      dim.runCommand(
        `summon minecraft:iron_golem ${Math.floor(cand.x)} ${Math.floor(cand.y)} ${Math.floor(cand.z)}`
      );
      const near = dim.getEntities({ location: cand, maxDistance: 3, type: "minecraft:iron_golem" }) || [];
      const fresh = near.find(e => e && e.isValid && !(e.hasTag && e.hasTag("ai_companion_bot")));
      if (fresh) {
        botEntity = fresh;
        spawnLoc = cand;
      }
    } catch (_) {}
  }

  if (!botEntity) {
    aiSpawnFailures++;
    aiSpawnFailAt.set(player.id, Date.now());
    try {
      console.warn(
        `[AiCompanionBot] [SPAWN_FAIL] 無法在 ${player.name} 附近生成 AI（空間不足或被阻擋），累計失敗 ${aiSpawnFailures} 次。`
      );
    } catch (_) {}
    return null;
  }

  try {
    botEntity.addTag("ai_companion_bot");
    botEntity.addTag(`ai_owner_${player.id}`);
  } catch (_) {}

  state = {
    ownerId: player.id,
    ownerName: player.name,
    entity: botEntity,
    mode: initialMode || "GUARD", // "DRAGON_SLAYER" | "BUILDER" | "GUARD"
    // v3.7：預設「不自動挖礦／砍樹」，避免 AI 在你遊玩時擅自改動地形。
    // 需要時再輸入「ai挖礦」或「!bot mine」手動開啟。
    autoHarvest: false,
    llmEnabled: false, // 可切換開啟 Gemini 3.8 Flash LLM 智慧大腦 (消耗 Token)
    llmTokensUsed: 0,
    llmCallsCount: 0,
    lastAutoLlmTick: 0,
    totalHarvestedCount: 0,
    totalKilledCount: 0,
    buildQueue: [],
    buildTotal: 0,
    buildPlaced: 0,
    buildBlueprintName: "",
    buildRecordBlocks: [],
    lastCrystalSnipeTick: 0
  };

  updateBotNameTag(state);
  activeBots.set(player.id, state);

  try {
    dim.playSound("beacon.activate", spawnLoc, { volume: 1.0, pitch: 1.3 });
    safeParticle(dim, "minecraft:totem_particle", { x: spawnLoc.x, y: spawnLoc.y + 1.5, z: spawnLoc.z });
  } catch (_) {}

  return state;
}

function updateBotNameTag(state) {
  if (!state || !state.entity || !state.entity.isValid) return;
  const harvestBadge = state.autoHarvest ? " §a[🪓砍樹挖礦:開]" : " §7[採集:關]";
  const llmBadge = state.llmTokensUsed > 0 ? ` §b[🧠LLM:${state.llmTokensUsed}T]` : " §8[0-Token]";
  const assistRemainMin = state.mode === "ASSIST" && state.assistExpiresTick
    ? Math.max(0, Math.ceil((state.assistExpiresTick - system.currentTick) / 1200))
    : 0;
  const modeLabels = {
    ASSIST: `§b[🤝 臨時借給 ${state.assistTargetName || "玩家"} · ${ASSIST_TASK_LABELS[state.assistTask] || "護衛"} · 剩 ${assistRemainMin} 分]`,
    AUTOPILOT: `§6[🌙 夜間全自動託管中 · 拆地獄結構/挖礦入箱]${llmBadge}`,
    FLATTEN: `§e[⛰️ 愚公移山整地工程 (對齊 Y=${state.flattenTargetY ?? 70})]${llmBadge}`,
    DRAGON_SLAYER: `§d[🐉 戰神屠龍]${harvestBadge}${llmBadge}`,
    BUILDER: `§e[🏗️ 建築師: ${state.buildBlueprintName || "施工中"}]${llmBadge}`,
    FREE: `§a[🌿 自由活動 · 自己散步]${llmBadge}`,
    GUARD: `§c[⚡ 戰神秒怪]${harvestBadge}${llmBadge}`
  };
  const label = modeLabels[state.mode] || "§b[AI戰神夥伴]";
  try {
    state.entity.nameTag = `§6👑 ${state.ownerName} 專屬戰神 AI\n${label}`;
  } catch (_) {}
}

export function despawnAiBot(player, silent = false) {
  if (!isAuthorizedAiOwner(player)) {
    if (!silent) rejectUnauthorized(player);
    return;
  }
  const state = activeBots.get(player.id);
  if (state) {
    try {
      if (state.entity && state.entity.isValid) {
        safeParticle(state.entity.dimension, "minecraft:totem_particle", state.entity.location);
        state.entity.remove();
      }
    } catch (_) {}
    activeBots.delete(player.id);
  }
  try {
    for (const dimName of ["overworld", "nether", "the_end"]) {
      const dim = world.getDimension(dimName);
      if (!dim) continue;
      for (const e of dim.getEntities({ tags: ["ai_companion_bot"] })) {
        if (e && e.isValid) e.remove();
      }
    }
  } catch (_) {}

  if (!silent && player.isValid) {
    player.sendMessage("§e🤖 [專屬AI] 已將您的戰神 AI 夥伴收回待命！");
    try {
      player.playSound("random.pop", { volume: 1.0, pitch: 0.9 });
    } catch (_) {}
  }
}

// ============================================================================
// 2. 戰神級全自動砍樹與礦脈連採引擎 (12格大範圍掃描 + 智慧防拆屋 + 瞬間入包)
// ============================================================================

// 判斷是否為人工建築方塊 (若原木緊鄰這些人工方塊，代表是房屋柱子，不砍！)
function isManMadeHouseBlock(typeId) {
  if (!typeId) return false;
  const t = typeId.toLowerCase();
  return (
    t.includes("planks") ||
    t.includes("glass") ||
    t.includes("door") ||
    t.includes("stairs") ||
    t.includes("slab") ||
    t.includes("chest") ||
    t.includes("barrel") ||
    t.includes("bed") ||
    t.includes("furnace") ||
    t.includes("crafting_table") ||
    t.includes("anvil") ||
    t.includes("enchanting_table") ||
    t.includes("lantern") ||
    t.includes("torch") ||
    t.includes("stone_brick") ||
    t.includes("brick") ||
    t.includes("carpet") ||
    t.includes("fence") ||
    t.includes("ladder")
  );
}

// 判斷是否為可砍伐的自然原木 (支援原版與 Biomes & Beyond 超凡生態模組所有樹木)
function isNaturalLogBlock(dim, x, y, z, typeId) {
  if (!typeId) return false;
  const t = typeId.toLowerCase();
  if (t.includes("stripped_")) return false; // 剝皮原木多為建築裝飾，不砍

  const isLog =
    t.endsWith("_log") ||
    t.endsWith("_stem") ||
    t === "minecraft:log" ||
    t === "minecraft:log2" ||
    t === "minecraft:mushroom_stem" ||
    t === "minecraft:bamboo";

  if (!isLog) return false;

  // 檢查 6 個相鄰面是否緊貼木板/窗戶/門/箱子等人工建築方塊，避免誤拆玩家木屋柱子
  const neighbors = [
    { dx: 1, dy: 0, dz: 0 }, { dx: -1, dy: 0, dz: 0 },
    { dx: 0, dy: 0, dz: 1 }, { dx: 0, dy: 0, dz: -1 },
    { dx: 0, dy: 1, dz: 0 }, { dx: 0, dy: -1, dz: 0 }
  ];
  for (const nb of neighbors) {
    try {
      const b = dim.getBlock({ x: x + nb.dx, y: y + nb.dy, z: z + nb.dz });
      if (b && !b.isAir && isManMadeHouseBlock(b.typeId)) {
        return false;
      }
    } catch (_) {}
  }
  return true;
}

// 判斷是否為可開採的礦石 (支援原版、深板岩、地獄與所有模組礦石)
function isHarvestableOreBlock(typeId) {
  if (!typeId) return false;
  const t = typeId.toLowerCase();
  return (
    t.endsWith("_ore") ||
    t.includes("_ore_") ||
    t === "minecraft:ancient_debris" ||
    t === "minecraft:gilded_blackstone" ||
    t === "minecraft:amethyst_cluster" ||
    t === "minecraft:raw_iron_block" ||
    t === "minecraft:raw_copper_block" ||
    t === "minecraft:raw_gold_block"
  );
}

// 將挖掘的礦石或原木轉換為直接給予玩家的對應戰利品
function resolveHarvestDropItem(typeId) {
  const t = typeId.toLowerCase();
  if (t.includes("coal_ore")) return { id: "minecraft:coal", amount: 2 };
  if (t.includes("iron_ore")) return { id: "minecraft:iron_ingot", amount: 2 }; // 自動精煉為鐵錠！
  if (t.includes("gold_ore") || t === "minecraft:gilded_blackstone") return { id: "minecraft:gold_ingot", amount: 2 }; // 自動精煉為金錠！
  if (t.includes("copper_ore")) return { id: "minecraft:copper_ingot", amount: 3 };
  if (t.includes("diamond_ore")) return { id: "minecraft:diamond", amount: 2 };
  if (t.includes("emerald_ore")) return { id: "minecraft:emerald", amount: 2 };
  if (t.includes("lapis_ore")) return { id: "minecraft:lapis_lazuli", amount: 6 };
  if (t.includes("redstone_ore")) return { id: "minecraft:redstone", amount: 5 };
  if (t.includes("quartz_ore")) return { id: "minecraft:quartz", amount: 3 };
  if (t === "minecraft:ancient_debris") return { id: "minecraft:netherite_scrap", amount: 2 };
  if (t === "minecraft:amethyst_cluster") return { id: "minecraft:amethyst_shard", amount: 4 };
  return { id: typeId, amount: 1 };
}

// ============================================================================
// 2.5. 挖礦／砍樹掃描器（v3.11：一次掃描 + 佇列分批採集）
//      - 舊版每 4 ticks 就重新掃 21×21×14 = 6174 格，卻一次只挖 8 格：
//        既吃效能、又常常「附近明明有礦卻沒動作」。
//      - 新版每 1 秒掃一次（XZ 半徑 12、上下 -8..+12），把找到的目標放進佇列，
//        之後每個 tick 從佇列挖 10 格，挖完才重掃。
//      - 結界規則調整：只有「樹木／木造建築」會被蘑菇結界擋下；
//        地下礦石在結界內仍可正常開採（否則基地 100×100 內完全挖不到礦）。
//      - 建築保護：緊貼木板、玻璃、箱子的礦石／原木一律不碰。
// ============================================================================
const HARVEST_SCAN_RADIUS = 12;
const HARVEST_SCAN_DOWN = 8;
const HARVEST_SCAN_UP = 12;
const HARVEST_SCAN_INTERVAL_TICKS = 20;
const HARVEST_BATCH_PER_TICK = 10;
const HARVEST_QUEUE_LIMIT = 400;

function touchesManMadeBlock(dim, x, y, z) {
  const offsets = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
  for (const [dx, dy, dz] of offsets) {
    try {
      const b = dim.getBlock({ x: x + dx, y: y + dy, z: z + dz });
      if (b && !b.isAir && isManMadeHouseBlock(b.typeId)) return true;
    } catch (_) {}
  }
  return false;
}

function ensureHarvestStats(state) {
  if (!state.harvestStats) {
    state.harvestStats = {
      scans: 0,
      checked: 0,
      unloaded: 0,
      found: 0,
      broken: 0,
      wardSkipped: 0,
      oreBuildSkipped: 0,
      logBuildSkipped: 0,
      lastScanTick: 0
    };
  }
  return state.harvestStats;
}

// 掃描一次，回傳依「礦石優先、距離近優先」排序的目標陣列
function scanHarvestTargets(player, state) {
  const dim = player.dimension;
  const pLoc = player.location;
  const px = Math.floor(pLoc.x);
  const py = Math.floor(pLoc.y);
  const pz = Math.floor(pLoc.z);
  const stats = ensureHarvestStats(state);
  const targets = [];
  const radiusSq = HARVEST_SCAN_RADIUS * HARVEST_SCAN_RADIUS;
  let checked = 0;
  let unloaded = 0;

  for (let dx = -HARVEST_SCAN_RADIUS; dx <= HARVEST_SCAN_RADIUS; dx++) {
    for (let dz = -HARVEST_SCAN_RADIUS; dz <= HARVEST_SCAN_RADIUS; dz++) {
      if (dx * dx + dz * dz > radiusSq) continue;
      for (let dy = -HARVEST_SCAN_DOWN; dy <= HARVEST_SCAN_UP; dy++) {
        const x = px + dx;
        const y = py + dy;
        const z = pz + dz;
        checked++;
        let b = null;
        try {
          b = dim.getBlock({ x, y, z });
        } catch (_) {
          unloaded++;
          continue;
        }
        if (!b || b.isAir || b.isLiquid) continue;
        const tid = b.typeId;
        const isOre = isHarvestableOreBlock(tid);
        const isLog = !isOre && isNaturalLogBlock(dim, x, y, z, tid);
        if (!isOre && !isLog) continue;

        // 建築保護：緊貼人工方塊的礦／木不碰，避免拆到玩家房子
        if (touchesManMadeBlock(dim, x, y, z)) {
          if (isOre) stats.oreBuildSkipped++;
          else stats.logBuildSkipped++;
          continue;
        }

        // 蘑菇守護結界：只保護樹木與木造建築；地下礦石照挖
        if (!isOre && findOverlappingWard(x, x, z, z, dim.id)) {
          stats.wardSkipped++;
          continue;
        }

        targets.push({ x, y, z, typeId: tid, isOre, isLog, dist: Math.hypot(dx, dy, dz) });
        if (targets.length >= HARVEST_QUEUE_LIMIT) break;
      }
      if (targets.length >= HARVEST_QUEUE_LIMIT) break;
    }
    if (targets.length >= HARVEST_QUEUE_LIMIT) break;
  }

  targets.sort((a, b) => (a.isOre === b.isOre ? a.dist - b.dist : a.isOre ? -1 : 1));

  stats.scans++;
  stats.checked = checked;
  stats.unloaded = unloaded;
  stats.found = targets.length;
  stats.lastScanTick = system.currentTick;
  state.harvestQueueDim = dim.id;
  state.harvestScanCenter = { x: pLoc.x, y: pLoc.y, z: pLoc.z };
  return targets;
}

// 每個 tick 呼叫：必要時重掃，之後從佇列分批挖（預設每 tick 10 格）
function performAutoHarvestAround(player, state) {
  if (!state.autoHarvest || !player || !player.isValid) return 0;
  const bot = state.entity;
  if (!bot || !bot.isValid) return 0;

  const dim = player.dimension;
  const stats = ensureHarvestStats(state);
  const now = system.currentTick;
  if (!state.harvestQueue) state.harvestQueue = [];

  // 換維度或跑太遠時作廢舊佇列：否則會拿舊座標去挖另一個維度／遠處的方塊
  const center = state.harvestScanCenter;
  const moved = center
    ? Math.hypot(player.location.x - center.x, player.location.z - center.z)
    : Infinity;
  if (state.harvestQueueDim !== dim.id || moved > 24) {
    state.harvestQueue = [];
    stats.lastScanTick = 0;
  }

  // 每 HARVEST_SCAN_INTERVAL_TICKS 才重掃一次（即使佇列空了也不立刻重掃，
  // 否則在沒有礦的地方會變成每個 tick 都掃 9 千多格，反而比舊版更卡）。
  const needScan =
    stats.lastScanTick === 0 ||
    now - stats.lastScanTick >= HARVEST_SCAN_INTERVAL_TICKS;

  if (needScan) {
    state.harvestQueue = scanHarvestTargets(player, state);
    if (state.harvestQueue.length > 0) {
      const first = state.harvestQueue[0];
      moveBotToward(bot, { x: first.x + 1.2, y: first.y, z: first.z + 1.2 }, 0.9, 1.8);
      drawParticleBeam(
        dim,
        { x: bot.location.x, y: bot.location.y + 1.6, z: bot.location.z },
        { x: first.x + 0.5, y: first.y + 0.5, z: first.z + 0.5 },
        "minecraft:endrod",
        1.2
      );
    }
  }

  if (state.harvestQueue.length === 0) return 0;

  let harvestedNow = 0;
  let brokeOre = false;
  const rewardSummary = new Map();
  const maxBatch = Math.min(HARVEST_BATCH_PER_TICK, state.harvestQueue.length);

  for (let i = 0; i < maxBatch; i++) {
    const t = state.harvestQueue.shift();
    if (!t) break;
    try {
      // v3.6：直接改寫方塊，確定真的挖掉才算數
      const removed = breakBlockAt(dim, t.x, t.y, t.z);
      if (removed !== 1) continue;
      stats.broken++;
      if (t.isOre) brokeOre = true;
      safeParticle(dim, "minecraft:villager_happy", { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });

      const drop = resolveHarvestDropItem(t.typeId);
      rewardSummary.set(drop.id, (rewardSummary.get(drop.id) || 0) + drop.amount);

      // 若是砍樹，順便清除該原木正上方與四周 1 格的樹葉，防止滿天懸空樹葉
      if (t.isLog) {
        for (let lx = -1; lx <= 1; lx++) {
          for (let ly = 0; ly <= 2; ly++) {
            for (let lz = -1; lz <= 1; lz++) {
              try {
                const lb = dim.getBlock({ x: t.x + lx, y: t.y + ly, z: t.z + lz });
                if (lb && !lb.isAir && lb.typeId.toLowerCase().includes("leaves")) {
                  breakBlockAt(dim, t.x + lx, t.y + ly, t.z + lz);
                }
              } catch (_) {}
            }
          }
        }
      }

      harvestedNow++;
    } catch (_) {}
  }

  // 將採集到的物資直接塞入 主人 的背包
  for (const [itemId, totalAmt] of rewardSummary.entries()) {
    try {
      giveItemSafely(player, new ItemStack(itemId, totalAmt));
    } catch (_) {
      try {
        runCmd(dim, `give @p[name="${player.name}"] ${itemId} ${totalAmt}`);
      } catch (__) {}
    }
  }

  if (harvestedNow > 0) {
    state.totalHarvestedCount = (state.totalHarvestedCount || 0) + harvestedNow;
    try {
      dim.playSound(brokeOre ? "dig.stone" : "dig.wood", player.location, { volume: 0.8, pitch: 1.2 });
    } catch (_) {}
    try {
      player.onScreenDisplay?.setActionBar(
        `§a🪓 [戰神AI · 自動挖礦砍樹] 本次 +${harvestedNow} 格§a（佇列剩 §e${state.harvestQueue.length}§a｜累計 §b${state.totalHarvestedCount}§a 格）`
      );
    } catch (_) {}
  }

  return harvestedNow;
}

// ============================================================================
// 3. 戰神級全自動屠龍與秒怪引擎 (AltoClef KillEnderDragonTask + 32格雷霆清場)
// ============================================================================

function eliminateNearbyHazards(player, dim) {
  try {
    const hazards = dim.getEntities({
      location: player.location,
      maxDistance: 20
    });
    for (const h of hazards) {
      if (!h || !h.isValid) continue;
      const tid = h.typeId.toLowerCase();
      if (
        tid.includes("dragon_fireball") ||
        tid.includes("area_effect_cloud") ||
        tid.includes("wither_skull") ||
        tid.includes("small_fireball") ||
        tid.includes("fireball") ||
        tid.includes("shulker_bullet") ||
        tid.includes("breeze_wind_charge")
      ) {
        safeParticle(dim, "minecraft:totem_particle", h.location);
        h.remove();
      }
    }
  } catch (_) {}
}

function tickDragonSlayerMode(player, state, currentTick) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;
  const dim = bot.dimension;
  const botLoc = bot.location;

  // 1. 消除龍息火球、毒雲與敵方投射物，並吸取戰利品與給予主人護盾
  eliminateNearbyHazards(player, dim);
  vacuumLootAndProtectOwner(player, dim, botLoc, currentTick);

  // 2. 掃描並秒殺靠近主人 12 格內的任何終界使者或雜兵，保護主人安全
  try {
    const closeMobs = dim.getEntities({ location: player.location, maxDistance: 12 }).filter(
      e => isHostileMob(e) && !e.typeId.toLowerCase().includes("ender_dragon")
    );
    for (const cm of closeMobs.slice(0, 4)) {
      dealTrueDamageToMob(cm, 150, player);
      safeParticle(dim, "minecraft:crit", { x: cm.location.x, y: cm.location.y + 1.0, z: cm.location.z });
    }
  } catch (_) {}

  // 3. 階段一 (DestroyEndCrystalsTask)：極速掃描並每 0.4 秒 (8 ticks) 轟爆一座終界水晶！
  let crystals = [];
  try {
    crystals = dim.getEntities({
      location: botLoc,
      maxDistance: 180,
      type: "minecraft:ender_crystal"
    }).filter(c => c && c.isValid);
  } catch (_) {}

  if (crystals.length > 0) {
    crystals.sort((a, b) => {
      const da = Math.hypot(a.location.x - botLoc.x, a.location.z - botLoc.z);
      const db = Math.hypot(b.location.x - botLoc.x, b.location.z - botLoc.z);
      return da - db;
    });

    const targetCrystal = crystals[0];
    const cLoc = targetCrystal.location;

    moveBotToward(bot, { x: cLoc.x, y: player.location.y, z: cLoc.z }, 0.95, 6.0);

    if (currentTick - state.lastCrystalSnipeTick >= 8) {
      state.lastCrystalSnipeTick = currentTick;

      // 自動破除黑曜石柱鐵柵欄
      const cx = Math.floor(cLoc.x);
      const cy = Math.floor(cLoc.y);
      const cz = Math.floor(cLoc.z);
      for (let x = cx - 2; x <= cx + 2; x++) {
        for (let y = cy - 1; y <= cy + 3; y++) {
          for (let z = cz - 2; z <= cz + 2; z++) {
            try {
              const b = dim.getBlock({ x, y, z });
              if (b && b.typeId === "minecraft:iron_bars") {
                breakBlockAt(dim, x, y, z);
              }
            } catch (_) {}
          }
        }
      }

      const eyeLoc = { x: botLoc.x, y: botLoc.y + 1.8, z: botLoc.z };
      drawParticleBeam(dim, eyeLoc, cLoc, "minecraft:endrod", 1.2);
      safeParticle(dim, "minecraft:huge_explosion_emitter", cLoc);
      try {
        dim.playSound("random.bow", botLoc, { volume: 1.5, pitch: 1.3 });
        dim.playSound("random.explode", cLoc, { volume: 2.5, pitch: 1.0 });
      } catch (_) {}

      try {
        targetCrystal.remove();
      } catch (_) {
        try { targetCrystal.kill(); } catch (__) {}
      }

      const remaining = Math.max(0, crystals.length - 1);
      player.sendMessage(
        `§d🤖 [戰神屠龍AI] 🎯 瞬爆終界水晶 §f(X:${cx}, Y:${cy}, Z:${cz})§d！剩餘水晶：§e${remaining} 座§d！`
      );
    }

    try {
      player.onScreenDisplay?.setActionBar(
        `§d🤖 [戰神屠龍AI] §e階段 1：極速摧毀黑曜石柱終界水晶 §f(剩餘 §c${crystals.length}§f 座)`
      );
    } catch (_) {}
    return;
  }

  // 4. 階段二 (KillEnderDragonTask)：鎖定全場終界龍或任何大型首領，每 0.2 秒高爆發輸出！
  let dragons = [];
  try {
    dragons = dim.getEntities({
      location: botLoc,
      maxDistance: 200
    }).filter(e => {
      if (!e || !e.isValid) return false;
      const t = e.typeId.toLowerCase();
      return t === "minecraft:ender_dragon" || isBossMob(e);
    });
  } catch (_) {}

  if (dragons.length === 0) {
    // 若附近無龍，順便清剿 32 格內其他小怪並執行自動砍樹/挖礦
    const killedMobs = performCombatSweep(player, state);
    if (killedMobs === 0) {
      performAutoHarvestAround(player, state);
      moveBotToward(bot, { x: player.location.x + 2, y: player.location.y, z: player.location.z + 2 }, 0.75, 2.5);
    }
    return;
  }

  const dragon = dragons[0];
  const dLoc = dragon.location;
  const heightDiff = dLoc.y - player.location.y;
  const isPerchingOrLow = heightDiff <= 14;

  // 每 4 ticks (0.2秒) 轟擊終界龍 45 點真傷 (每秒 225 點傷害，4秒內直接秒殺 200 HP 終界龍！)
  const strikeDamage = isPerchingOrLow ? 50 : 35;
  moveBotToward(bot, { x: dLoc.x, y: Math.min(dLoc.y, player.location.y + 3), z: dLoc.z }, 1.1, 3.0);

  const eyeLoc = { x: botLoc.x, y: botLoc.y + 1.8, z: botLoc.z };
  drawParticleBeam(dim, eyeLoc, { x: dLoc.x, y: dLoc.y + 1.5, z: dLoc.z }, "minecraft:endrod", 1.5);
  safeParticle(dim, "minecraft:huge_explosion_emitter", { x: dLoc.x, y: dLoc.y + 1.0, z: dLoc.z });
  safeParticle(dim, "minecraft:totem_particle", { x: dLoc.x, y: dLoc.y + 2.0, z: dLoc.z });

  if (currentTick % 8 === 0) {
    try {
      dim.playSound("random.explode", dLoc, { volume: 1.4, pitch: 1.2 });
      dim.playSound("mob.irongolem.attack", botLoc, { volume: 1.2, pitch: 1.1 });
    } catch (_) {}
  }

  dealTrueDamageToMob(dragon, strikeDamage, player);

  let curHp = 0;
  let maxHp = 200;
  try {
    const hpComp = dragon.getComponent("minecraft:health");
    if (hpComp && dragon.isValid) {
      curHp = Math.max(0, Math.ceil(hpComp.currentValue));
      maxHp = Math.max(1, Math.ceil(hpComp.effectiveMax || 200));
    }
  } catch (_) {}

  const filledBars = Math.max(0, Math.min(10, Math.round((curHp / maxHp) * 10)));
  const hpBar = "§c" + "█".repeat(filledBars) + "§7" + "░".repeat(10 - filledBars);
  try {
    player.onScreenDisplay?.setActionBar(
      `§5🐉 終界龍/首領: [${hpBar}§5] §f${curHp}/${maxHp} HP §7｜ §6⚡ 戰神AI雷霆連擊中 (-${strikeDamage} HP/0.2秒)`
    );
  } catch (_) {}
}

// 32 格全方位雷霆清怪引擎 (每次呼叫同時斬殺最多 5 隻敵對生物)
function performCombatSweep(player, state) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return 0;
  const dim = bot.dimension;

  let hostiles = [];
  try {
    hostiles = dim.getEntities({
      location: player.location,
      maxDistance: 32
    }).filter(e => isHostileMob(e));
  } catch (_) {}

  if (hostiles.length === 0) return 0;

  hostiles.sort((a, b) => {
    const da = Math.hypot(a.location.x - player.location.x, a.location.z - player.location.z);
    const db = Math.hypot(b.location.x - player.location.x, b.location.z - player.location.z);
    return da - db;
  });

  const primary = hostiles[0];
  moveBotToward(bot, primary.location, 1.0, 2.0);

  const targets = hostiles.slice(0, 5);
  let hitCount = 0;
  const eyeLoc = { x: bot.location.x, y: bot.location.y + 1.8, z: bot.location.z };

  for (const mob of targets) {
    if (!mob || !mob.isValid) continue;
    const mLoc = mob.location;
    const dmg = isBossMob(mob) ? 50 : 120; // 一般怪物 120 點破甲真傷直接秒殺！

    drawParticleBeam(dim, eyeLoc, { x: mLoc.x, y: mLoc.y + 1.0, z: mLoc.z }, "minecraft:endrod", 1.6);
    safeParticle(dim, "minecraft:crit", { x: mLoc.x, y: mLoc.y + 1.0, z: mLoc.z });
    safeParticle(dim, "minecraft:totem_particle", { x: mLoc.x, y: mLoc.y + 1.2, z: mLoc.z });

    const killed = dealTrueDamageToMob(mob, dmg, player);
    if (killed) {
      state.totalKilledCount = (state.totalKilledCount || 0) + 1;
    }
    hitCount++;
  }

  try {
    dim.playSound("mob.irongolem.attack", bot.location, { volume: 1.0, pitch: 1.2 });
    dim.playSound("random.orb", player.location, { volume: 0.4, pitch: 1.5 });
  } catch (_) {}

  try {
    player.onScreenDisplay?.setActionBar(
      `§c⚡ [戰神AI · 雷霆清場] 鎖定轟擊 §e${hitCount}§c 隻怪物 (破甲秒殺 120 DMG ｜ 累計斬殺: §6${state.totalKilledCount}§c 隻)`
    );
  } catch (_) {}

  return hitCount;
}

// ============================================================================
// 4. Baritone / AltoClef 架構：藍圖逐塊建造系統 (ConstructStructureTask)
// ============================================================================

export const AI_BLUEPRINTS = [
  {
    id: "cabin",
    name: "🏡 雙層景觀生存木屋 (7×7 全家具版)",
    desc: "含鵝卵石地基、橡木立柱、玻璃窗、斜屋頂、床、工作台、熔爐、雙大箱與燈籠",
    radiusX: 3,
    radiusZ: 3,
    generate(ox, oy, oz) {
      const blocks = [];
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const isEdge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
          blocks.push({ x: ox + dx, y: oy, z: oz + dz, blockId: isEdge ? "cobblestone" : "oak_planks" });
        }
      }
      blocks.push({ x: ox, y: oy, z: oz + 4, blockId: "stone_brick_stairs [\"weirdo_direction\"=3]" });

      for (let dy = 1; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          for (let dz = -3; dz <= 3; dz++) {
            const isCorner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
            const isWall = Math.abs(dx) === 3 || Math.abs(dz) === 3;
            if (!isWall) continue;
            if (dx === 0 && dz === 3 && (dy === 1 || dy === 2)) continue;

            if (isCorner) {
              blocks.push({ x: ox + dx, y: oy + dy, z: oz + dz, blockId: "oak_log" });
            } else if (dy === 2 && (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) && !(dx === 0 && dz === 3)) {
              blocks.push({ x: ox + dx, y: oy + dy, z: oz + dz, blockId: "glass_pane" });
            } else {
              blocks.push({ x: ox + dx, y: oy + dy, z: oz + dz, blockId: "oak_planks" });
            }
          }
        }
      }

      blocks.push({ x: ox, y: oy + 1, z: oz + 3, blockId: "wooden_door [\"direction\"=1,\"upper_block_bit\":false]" });
      blocks.push({ x: ox, y: oy + 2, z: oz + 3, blockId: "wooden_door [\"direction\"=1,\"upper_block_bit\":true]" });
      blocks.push({ x: ox - 2, y: oy + 1, z: oz - 2, blockId: "crafting_table" });
      blocks.push({ x: ox - 1, y: oy + 1, z: oz - 2, blockId: "furnace" });
      blocks.push({ x: ox + 1, y: oy + 1, z: oz - 2, blockId: "chest" });
      blocks.push({ x: ox + 2, y: oy + 1, z: oz - 2, blockId: "chest" });
      blocks.push({ x: ox - 2, y: oy + 1, z: oz + 1, blockId: "torch" });
      blocks.push({ x: ox + 2, y: oy + 1, z: oz + 1, blockId: "torch" });

      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          blocks.push({ x: ox + dx, y: oy + 4, z: oz + dz, blockId: "spruce_planks" });
        }
      }
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          blocks.push({ x: ox + dx, y: oy + 5, z: oz + dz, blockId: "cobblestone_slab" });
        }
      }
      blocks.push({ x: ox, y: oy + 3, z: oz, blockId: "lantern [\"hanging\"=true]" });
      return blocks;
    }
  },
  {
    id: "watchtower",
    name: "🏰 石磚防禦瞭望箭塔 (5×5 狙擊高塔)",
    desc: "堅固石磚外牆、攀爬梯、頂層垛口射擊平台與全方位照明",
    radiusX: 2,
    radiusZ: 2,
    generate(ox, oy, oz) {
      const blocks = [];
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          blocks.push({ x: ox + dx, y: oy, z: oz + dz, blockId: "stone_bricks" });
        }
      }
      for (let dy = 1; dy <= 6; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const isEdge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
            if (!isEdge) continue;
            if (dx === 0 && dz === 2 && (dy === 1 || dy === 2)) continue;
            if (dy === 4 && (dx === 0 || dz === 0)) {
              blocks.push({ x: ox + dx, y: oy + dy, z: oz + dz, blockId: "iron_bars" });
            } else {
              blocks.push({ x: ox + dx, y: oy + dy, z: oz + dz, blockId: "stone_bricks" });
            }
          }
        }
        blocks.push({ x: ox, y: oy + dy, z: oz - 1, blockId: "ladder [\"facing_direction\"=3]" });
      }
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dx === 0 && dz === -1) continue;
          blocks.push({ x: ox + dx, y: oy + 7, z: oz + dz, blockId: "stone_bricks" });
        }
      }
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const isEdge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
          if (isEdge && (Math.abs(dx) + Math.abs(dz)) % 2 === 0) {
            blocks.push({ x: ox + dx, y: oy + 8, z: oz + dz, blockId: "cobblestone_wall" });
          }
        }
      }
      blocks.push({ x: ox - 2, y: oy + 9, z: oz - 2, blockId: "torch" });
      blocks.push({ x: ox + 2, y: oy + 9, z: oz - 2, blockId: "torch" });
      blocks.push({ x: ox - 2, y: oy + 9, z: oz + 2, blockId: "torch" });
      blocks.push({ x: ox + 2, y: oy + 9, z: oz + 2, blockId: "torch" });
      return blocks;
    }
  },
  {
    id: "end_bunker",
    name: "🛡️ 終界屠龍防空掩體 (5×5 防終界使者安全屋)",
    desc: "黑曜石頂蓋＋室內限高 2 格（終界使者無法進入）＋四角照明與補給台",
    radiusX: 2,
    radiusZ: 2,
    generate(ox, oy, oz) {
      const blocks = [];
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          blocks.push({ x: ox + dx, y: oy, z: oz + dz, blockId: "cobblestone" });
          blocks.push({ x: ox + dx, y: oy + 3, z: oz + dz, blockId: "obsidian" });
        }
      }
      const corners = [
        { dx: -2, dz: -2 }, { dx: 2, dz: -2 },
        { dx: -2, dz: 2 }, { dx: 2, dz: 2 }
      ];
      for (const c of corners) {
        blocks.push({ x: ox + c.dx, y: oy + 1, z: oz + c.dz, blockId: "obsidian" });
        blocks.push({ x: ox + c.dx, y: oy + 2, z: oz + c.dz, blockId: "obsidian" });
      }
      blocks.push({ x: ox, y: oy + 1, z: oz, blockId: "crafting_table" });
      blocks.push({ x: ox + 1, y: oy + 1, z: oz, blockId: "chest" });
      blocks.push({ x: ox - 1, y: oy + 1, z: oz, blockId: "torch" });
      return blocks;
    }
  },
  {
    id: "greenhouse",
    name: "🌾 自動照明灌溉溫室農田 (7×7 生態農場)",
    desc: "中央活水灌溉、滿鋪小麥耕地、四周木柵欄與海晶燈照明",
    radiusX: 3,
    radiusZ: 3,
    generate(ox, oy, oz) {
      const blocks = [];
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const isEdge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
          if (dx === 0 && dz === 0) {
            blocks.push({ x: ox, y: oy, z: oz, blockId: "water" });
            blocks.push({ x: ox, y: oy + 2, z: oz, blockId: "sea_lantern" });
          } else if (isEdge) {
            blocks.push({ x: ox + dx, y: oy, z: oz + dz, blockId: "oak_planks" });
            if (!(dx === 0 && dz === 3)) {
              blocks.push({ x: ox + dx, y: oy + 1, z: oz + dz, blockId: "oak_fence" });
            } else {
              blocks.push({ x: ox + dx, y: oy + 1, z: oz + dz, blockId: "fence_gate" });
            }
          } else {
            blocks.push({ x: ox + dx, y: oy, z: oz + dz, blockId: "farmland [\"moisturized_amount\"=7]" });
            blocks.push({ x: ox + dx, y: oy + 1, z: oz + dz, blockId: "wheat [\"growth\"=7]" });
          }
        }
      }
      return blocks;
    }
  },
  {
    id: "temple",
    name: "⛩️ 東方殿閣神社 (13×13 雙重簷白牆木構)",
    desc: "黑石基座＋白玉平台欄杆、木構白牆殿身、深色琉璃雙重簷與飛簷翹角、綠門窗櫺、簷下燈籠與金頂",
    radiusX: 8,
    radiusZ: 8,
    generate(ox, oy, oz) {
      const blocks = [];
      const put = (x, y, z, blockId) => blocks.push({ x: ox + x, y: oy + y, z: oz + z, blockId });

      // ---- 1) 黑石地基 + 白石平台 ----
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) {
          put(dx, -1, dz, "polished_blackstone_bricks");
          put(dx, 0, dz, "quartz_block");
        }
      }
      // 白石平台第二層（完整 13×13，讓欄杆有立足面）
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) put(dx, 1, dz, "quartz_block");
      }

      // ---- 2) 白玉欄杆（正面中央留出入口）----
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) {
          if (Math.abs(dx) !== 6 && Math.abs(dz) !== 6) continue;
          if (dz === 6 && Math.abs(dx) <= 2) continue;
          put(dx, 2, dz, "quartz_block");
        }
      }

      // ---- 3) 正階與側階 ----
      for (let dx = -2; dx <= 2; dx++) {
        put(dx, 0, 7, "quartz_block");
        put(dx, -1, 8, "polished_blackstone_bricks");
      }
      for (let dz = -1; dz <= 1; dz++) {
        put(7, 0, dz, "quartz_block");
        put(-7, 0, dz, "quartz_block");
        put(8, -1, dz, "polished_blackstone_bricks");
        put(-8, -1, dz, "polished_blackstone_bricks");
      }

      // ---- 4) 殿身（9×9：y+2..y+5 牆、y+6 樑）----
      for (let y = 2; y <= 5; y++) {
        for (let dx = -4; dx <= 4; dx++) {
          for (let dz = -4; dz <= 4; dz++) {
            const onX = Math.abs(dx) === 4;
            const onZ = Math.abs(dz) === 4;
            if (!onX && !onZ) continue;
            if (onX && onZ) {
              put(dx, y, dz, "dark_oak_log");
              continue;
            }
            const t = onX ? dz : dx;
            let id;
            if (y === 2) id = "quartz_block";
            else if (Math.abs(t) === 4 || Math.abs(t) === 2 || t === 0) id = "dark_oak_planks";
            else id = "brown_stained_glass_pane";
            if (dz === 4 && dx === 0 && y <= 3) id = "green_terracotta";
            put(dx, y, dz, id);
          }
        }
      }
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          if (Math.abs(dx) === 4 || Math.abs(dz) === 4) put(dx, 6, dz, "dark_oak_planks");
        }
      }

      // ---- 5) 第一重屋簷（13×13 深色琉璃瓦，外挑 2 格）----
      for (let dx = -6; dx <= 6; dx++) {
        for (let dz = -6; dz <= 6; dz++) put(dx, 7, dz, "deepslate_tiles");
      }
      // 飛簷翹角
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) {
          put(7 * s, 8, 7 * t, "deepslate_tiles");
          put(6 * s, 8, 7 * t, "deepslate_tiles");
          put(7 * s, 8, 6 * t, "deepslate_tiles");
        }
      }
      // 簷下燈籠
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) put(6 * s, 6, 6 * t, "lantern");
      }
      put(0, 6, 6, "lantern");

      // ---- 6) 上層樓閣（5×5：y+8..y+9 牆、y+10 樑）----
      for (let y = 8; y <= 9; y++) {
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const onX = Math.abs(dx) === 2;
            const onZ = Math.abs(dz) === 2;
            if (!onX && !onZ) continue;
            if (onX && onZ) {
              put(dx, y, dz, "dark_oak_log");
              continue;
            }
            const t = onX ? dz : dx;
            put(dx, y, dz, Math.abs(t) === 2 ? "dark_oak_planks" : (y === 8 ? "quartz_block" : "brown_stained_glass_pane"));
          }
        }
      }
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 || Math.abs(dz) === 2) put(dx, 10, dz, "dark_oak_planks");
        }
      }

      // ---- 7) 第二重屋簷（9×9 → 7×7 → 5×5 → 3×3）＋金頂 ----
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) put(dx, 11, dz, "deepslate_tiles");
      }
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) {
          put(5 * s, 12, 5 * t, "deepslate_tiles");
          put(4 * s, 12, 5 * t, "deepslate_tiles");
          put(5 * s, 12, 4 * t, "deepslate_tiles");
        }
      }
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) put(dx, 12, dz, "deepslate_tiles");
      }
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) put(dx, 13, dz, "deepslate_tiles");
      }
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) put(dx, 14, dz, "deepslate_tiles");
      }
      put(0, 15, 0, "gold_block");
      put(0, 16, 0, "polished_blackstone");

      return blocks;
    }
  }
];

export function startAiBlueprintBuild(player, blueprintId) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const blueprint = AI_BLUEPRINTS.find(b => b.id === blueprintId) || AI_BLUEPRINTS[0];
  const dim = player.dimension;

  let viewDir = { x: 0, z: 1 };
  try {
    const vd = player.getViewDirection();
    const len = Math.hypot(vd.x, vd.z);
    if (len > 0.01) {
      viewDir = { x: vd.x / len, z: vd.z / len };
    }
  } catch (_) {}

  // 小藍圖維持原本「正前方 6 格」；大型 NBT 藍圖（有 front 設定）會自動往後退，
  // 讓建築最近的一面仍與玩家保持約 4~6 格，不會把玩家蓋在牆裡。
  // anchor: "center" 的藍圖（內裝補強）則以玩家所在位置為中心、對齊腳下高度。
  const isCenterAnchor = blueprint.anchor === "center";
  const offset = isCenterAnchor
    ? 0
    : (Array.isArray(blueprint.front) ? 6 + Math.max(0, (blueprint.radiusX || 0) - 2) : 6);

  const ox = Math.floor(player.location.x + viewDir.x * offset);
  const oy = Math.floor(player.location.y) - (isCenterAnchor ? (blueprint.yShift || 0) : 0);
  const oz = Math.floor(player.location.z + viewDir.z * offset);

  const minX = ox - blueprint.radiusX - 1;
  const maxX = ox + blueprint.radiusX + 1;
  const minZ = oz - blueprint.radiusZ - 1;
  const maxZ = oz + blueprint.radiusZ + 1;
  const hitWard = findOverlappingWard(minX, maxX, minZ, maxZ, dim.id);
  if (hitWard) {
    player.sendMessage(
      `§c🛡️ [守護結界] 建造受阻！目標區域位於 §6(X:${hitWard.x}, Y:${hitWard.y}, Z:${hitWard.z})§c 的 100×100 蘑菇守護結界範圍內，禁止使用 AI 自動蓋房！`
    );
    try {
      player.playSound("note.bass", { volume: 1.0, pitch: 0.8 });
    } catch (_) {}
    return;
  }

  const state = getOrSpawnAiBot(player, "BUILDER");
  if (!state) return;

  // 有 front 設定的藍圖（NBT 轉出來的大建築）會自動旋轉，讓正面朝向玩家
  let rotation = 0;
  let facingNote = "";
  if (Array.isArray(blueprint.front)) {
    if (isCenterAnchor) {
      // 以玩家為中心的藍圖：依「看的方向」決定旋轉
      if (Math.abs(viewDir.x) > Math.abs(viewDir.z)) rotation = viewDir.x > 0 ? 90 : 270;
      else rotation = viewDir.z > 0 ? 180 : 0;
      facingNote = `\n§7• 以您所在位置為中心對齊（旋轉 §f${rotation}°§7）。`;
    } else {
      const dx = player.location.x - ox;
      const dz = player.location.z - oz;
      if (Math.abs(dx) > Math.abs(dz)) rotation = dx > 0 ? 90 : 270;
      else rotation = dz > 0 ? 180 : 0;
      facingNote = `\n§7• 已自動旋轉 §f${rotation}°§7，讓建築正面朝向您。`;
    }
  }

  // 少數藍圖需要先「開洞」（例如內裝版要把樓板挖出梯井）
  if (Array.isArray(blueprint.clear) && blueprint.clear.length > 0) {
    const S = blueprint.size ? blueprint.size[0] : 27;
    const half = (S - 1) >> 1;
    const v = Math.round(rotation / 90) & 3;
    for (const c of blueprint.clear) {
      const cx = Number(c[0]);
      const cy = Number(c[1]);
      const cz = Number(c[2]);
      let rx = cx;
      let rz = cz;
      if (v === 1) { rx = S - 1 - cz; rz = cx; }
      else if (v === 2) { rx = S - 1 - cx; rz = S - 1 - cz; }
      else if (v === 3) { rx = cz; rz = S - 1 - cx; }
      try {
        breakBlockAt(dim, ox + rx - half, oy + cy, oz + rz - half);
      } catch (_) {}
    }
  }

  const rawBlocks = blueprint.generate(ox, oy, oz, rotation);
  rawBlocks.sort((a, b) => a.y - b.y);

  state.mode = "BUILDER";
  state.buildBlueprintName = blueprint.name;
  state.buildQueue = rawBlocks;
  state.buildTotal = rawBlocks.length;
  state.buildPlaced = 0;
  state.buildRecordBlocks = [];
  updateBotNameTag(state);

  player.sendMessage(
    `§a🤖 [AI建築師] 已接收藍圖【§e${blueprint.name}§a】！\n` +
    `§f• 建築中心座標：§e(X: ${ox}, Y: ${oy}, Z: ${oz})§f ｜ 總計 §b${rawBlocks.length}§f 個結構方塊\n` +
    `§7• AI 機器人正高速施工中（輸入 §f!bot undo§7 可隨時撤銷復原）！` + facingNote
  );
}

function tickBuilderMode(player, state) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;
  const dim = bot.dimension;

  if (!state.buildQueue || state.buildQueue.length === 0) {
    state.mode = "GUARD";
    updateBotNameTag(state);
    return;
  }

  const nextTarget = state.buildQueue[0];
  moveBotToward(bot, { x: nextTarget.x + 1.5, y: nextTarget.y, z: nextTarget.z + 1.5 }, 0.9, 1.8);

  const batchCount = Math.min(5, state.buildQueue.length);
  for (let i = 0; i < batchCount; i++) {
    const task = state.buildQueue.shift();
    if (!task) break;
    try {
      // v3.6：放置方塊同樣改用 Script API 直寫並驗證，蓋房不會再「蓋了等於沒蓋」
      if (!setBlockHard(dim, task.x, task.y, task.z, task.blockId)) continue;
      state.buildRecordBlocks.push({ x: task.x, y: task.y, z: task.z, dimId: dim.id });
      state.buildPlaced++;
      safeParticle(dim, "minecraft:villager_happy", { x: task.x + 0.5, y: task.y + 0.5, z: task.z + 0.5 });
    } catch (_) {}
  }

  try {
    dim.playSound("dig.wood", nextTarget, { volume: 0.7, pitch: 1.1 });
  } catch (_) {}

  const pct = Math.min(100, Math.round((state.buildPlaced / Math.max(1, state.buildTotal)) * 100));
  try {
    player.onScreenDisplay?.setActionBar(
      `§e🤖 [AI建築師] 正在興建 ${state.buildBlueprintName}：§a${state.buildPlaced}/${state.buildTotal} (${pct}%)`
    );
  } catch (_) {}

  if (state.buildQueue.length === 0) {
    lastBuildRecords.set(player.id, {
      blueprintName: state.buildBlueprintName,
      blocks: state.buildRecordBlocks,
      dimId: dim.id
    });
    state.mode = "GUARD";
    updateBotNameTag(state);

    try {
      player.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.1 });
      safeParticle(dim, "minecraft:totem_particle", { x: bot.location.x, y: bot.location.y + 1.5, z: bot.location.z });
    } catch (_) {}

    player.sendMessage(
      `§a§l==================== 🏗️ AI 建築施工完成 ====================§r\n` +
      `§e您的 AI 夥伴已完成【${state.buildBlueprintName}】的全部 ${state.buildTotal} 個方塊建造！\n` +
      `§a✓ 已自動轉回【⚡ 戰神秒怪護衛 ＋ 自動砍樹挖礦模式】。\n` +
      `§7※ 若想更換位置或拆除，輸入 §f!bot undo§7 即可一鍵清除復原！\n` +
      `§a§l============================================================§r`
    );
  }
}

export function undoLastAiBuild(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }
  const record = lastBuildRecords.get(player.id);
  if (!record || !Array.isArray(record.blocks) || record.blocks.length === 0) {
    player.sendMessage("§c🤖 [AI建築師] 目前沒有可撤銷的 AI 建築紀錄！");
    return;
  }

  const dim = world.getDimension(record.dimId || player.dimension.id);
  if (!dim) return;

  const queue = [...record.blocks].reverse();
  const total = queue.length;
  let removed = 0;
  let done = 0;
  lastBuildRecords.delete(player.id);

  player.sendMessage(
    `§a🤖 [AI建築師] 開始撤銷【${record.blueprintName}】（共 ${total} 格），將分批拆除以避免伺服器卡頓…`
  );

  // v3.10：改成分批拆除。一次同步拆完 4000+ 格會卡住主執行緒超過 10 秒，
  // 觸發 Watchdog 直接關閉伺服器（2026-10-31 14:43 曾因此關服一次）。
  const runId = system.runInterval(() => {
    let budget = 60;
    while (queue.length > 0 && budget > 0) {
      const b = queue.pop();
      budget--;
      done++;
      if (breakBlockAt(dim, b.x, b.y, b.z) === 1) removed++;
    }
    if (player.isValid && done % 600 === 0) {
      try {
        player.onScreenDisplay?.setActionBar(`§e🤖 撤銷中… ${done}/${total} 格（已移除 ${removed}）`);
      } catch (_) {}
    }
    if (queue.length === 0) {
      system.clearRun(runId);
      if (player.isValid) {
        player.sendMessage(
          `§a🤖 [AI建築師] 已成功拆除並復原【${record.blueprintName}】（請求 ${total} 格，實際移除 ${removed} 格）！`
        );
        try {
          player.playSound("random.break", { volume: 1.0, pitch: 1.0 });
        } catch (_) {}
      }
    }
  }, 1);
}

// ============================================================================
// 5. 戰神貼身護衛 ＋ 全自動連根砍樹/礦脈連採模式 (GUARD Mode)
// ============================================================================

function tickGuardMode(player, state, currentTick) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;
  const dim = bot.dimension;

  // 1. 消除投射物威脅、自動吸附 36 格內所有掉落物與經驗球、為主人續期護盾
  eliminateNearbyHazards(player, dim);
  vacuumLootAndProtectOwner(player, dim, bot.location, currentTick);

  // 2. 優先掃描 32 格內敵對怪物並進行雷霆秒殺 (一次最多連斬 5 隻，120 真傷)
  const hitCount = performCombatSweep(player, state);

  // 3. 自動連根砍樹與礦脈連採（v3.7 起預設關閉；只有手動輸入「ai挖礦」才會開啟）
  const harvestedCount = performAutoHarvestAround(player, state);

  // 4. 若當下無怪也無樹/礦，緊隨在主人身旁 2.5 格護衛
  if (hitCount === 0 && harvestedCount === 0) {
    moveBotToward(bot, { x: player.location.x - 1.8, y: player.location.y, z: player.location.z - 1.8 }, 0.75, 2.5);
  }
}

// ============================================================================
// 5.0.1. 🌿 自由活動模式 (FREE Mode · 0 Token)
//      - 以切換當下的位置為中心，在附近隨機散步，不再貼著主人
//      - 不跟隨、不主動採集、不追怪，純粹放風陪玩
// ============================================================================
function tickFreeMode(player, state, currentTick) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;

  // 第一次進入時記住錨點
  if (!state.freeAnchor || typeof state.freeAnchor.x !== "number") {
    state.freeAnchor = { x: bot.location.x, y: bot.location.y, z: bot.location.z };
    state.freeTarget = null;
    state.freeNextPickTick = 0;
  }
  const anchor = state.freeAnchor;
  const awayDist = Math.hypot(bot.location.x - anchor.x, bot.location.z - anchor.z);

  // 走太遠就折返，避免跑到未載入區或危險地形
  if (awayDist > 16) {
    state.freeTarget = { x: anchor.x, y: anchor.y, z: anchor.z };
    state.freeNextPickTick = currentTick + 80;
    moveBotToward(bot, state.freeTarget, 0.6, 1.0);
    return;
  }

  // 每 6～14 秒挑一個新散步點（錨點半徑 4～11 格）
  if (!state.freeTarget || currentTick >= (state.freeNextPickTick || 0)) {
    const ang = Math.random() * Math.PI * 2;
    const r = 4 + Math.random() * 7;
    state.freeTarget = {
      x: anchor.x + Math.cos(ang) * r,
      y: anchor.y,
      z: anchor.z + Math.sin(ang) * r
    };
    state.freeNextPickTick = currentTick + 120 + Math.floor(Math.random() * 160);
  }

  moveBotToward(bot, state.freeTarget, 0.45, 1.0);
}

// ============================================================================
// 5.1. 🤝 遠端指派 AI 支援其他線上玩家 (ASSIST Mode · 0 Token)
//      - 只有 主人 能指派 / 召回；被支援的玩家無法操控 AI
//      - AI 以「被支援玩家」為中心執行護衛秒怪、撿物、補血或砍樹挖礦，物品進對方背包
// ============================================================================

function normalizePlayerName(name) {
  return String(name || "").toLowerCase().replace(/\s+/g, "");
}

function findOnlinePlayerByName(query) {
  const q = normalizePlayerName(query);
  if (!q) return null;
  const others = world.getAllPlayers().filter(p => p.isValid && !isAuthorizedAiOwner(p));
  return (
    others.find(p => normalizePlayerName(p.name) === q) ||
    others.find(p => normalizePlayerName(p.name).startsWith(q)) ||
    others.find(p => normalizePlayerName(p.name).includes(q)) ||
    null
  );
}

export function startAssistPlayer(owner, target, task = "GUARD", minutes = 10) {
  if (!isAuthorizedAiOwner(owner)) {
    rejectUnauthorized(owner);
    return false;
  }
  if (!target || !target.isValid || isAuthorizedAiOwner(target)) {
    owner.sendMessage("§c🤝 [遠端支援] 找不到這位線上玩家（不能指派給自己）。");
    return false;
  }
  const safeTask = ASSIST_TASK_LABELS[task] ? task : "GUARD";

  const state = getOrSpawnAiBot(owner);
  if (!state || !state.entity || !state.entity.isValid) {
    owner.sendMessage("§c🤝 [遠端支援] AI 夥伴召喚失敗，請稍後再試。");
    return false;
  }

  if (state.mode !== "ASSIST") {
    state.assistPrevHarvest = Boolean(state.autoHarvest);
  }
  state.mode = "ASSIST";
  state.assistTargetId = target.id;
  state.assistTargetName = target.name;
  state.assistTask = safeTask;
  state.assistStartTick = system.currentTick;
  state.assistKillsAtStart = state.totalKilledCount || 0;
  state.autoHarvest = safeTask === "HARVEST";
  // 臨時借用：預設 10 分鐘後自動收回（1~120 分鐘）
  const mins = Math.max(1, Math.min(120, Math.round(Number(minutes) || 10)));
  state.assistMinutes = mins;
  state.assistExpiresTick = system.currentTick + mins * 20 * 60;
  state.assistWarned = false;

  try {
    state.entity.teleport(
      { x: target.location.x + 1.5, y: target.location.y, z: target.location.z + 1.5 },
      { dimension: target.dimension }
    );
    safeParticle(target.dimension, "minecraft:totem_particle", target.location);
  } catch (_) {}
  updateBotNameTag(state);

  owner.sendMessage(
    `§b🤝 [臨時借出] 已把 AI 借給 §e${target.name}§b 執行【${ASSIST_TASK_LABELS[safeTask]}】§7（${mins} 分鐘後自動收回｜0 Token）§b。\n` +
    `§7  輸入 §fai回來§7 可提前收回；支援期間 AI 只會護衛/打怪/撿物${safeTask === "HARVEST" ? "、砍樹挖礦" : ""}，不會碰你的地形。`
  );
  try {
    target.sendMessage(
      `§b🤝 §e${owner.name}§b 臨時把專屬戰神 AI 借給你（${ASSIST_TASK_LABELS[safeTask]}｜${mins} 分鐘）！` +
      (safeTask === "HARVEST" ? "§7 附近的原木與礦石會被採下並放進你的背包。" : "§7 AI 會跟著你、幫你打怪與撿物。") +
      `§7（本功能 0 Token，AI 不會亂挖你的地形）`
    );
    target.playSound("random.levelup", { volume: 0.8, pitch: 1.2 });
  } catch (_) {}
  return true;
}

export function stopAssistPlayer(owner, reason = "") {
  const state = activeBots.get(owner?.id);
  if (!state || state.mode !== "ASSIST") {
    if (owner?.isValid && !reason) owner.sendMessage("§7🤝 [遠端支援] AI 目前沒有在支援其他玩家。");
    return;
  }
  const targetName = state.assistTargetName || "玩家";
  const kills = Math.max(0, (state.totalKilledCount || 0) - (state.assistKillsAtStart || 0));
  const target = world.getAllPlayers().find(p => p.id === state.assistTargetId);

  state.mode = "GUARD";
  state.autoHarvest = Boolean(state.assistPrevHarvest);
  state.assistTargetId = null;
  state.assistTargetName = "";
  state.assistTask = null;
  state.assistExpiresTick = 0;
  state.assistMinutes = 0;

  try {
    if (state.entity && state.entity.isValid && owner?.isValid) {
      state.entity.teleport(
        { x: owner.location.x + 1.5, y: owner.location.y, z: owner.location.z + 1.5 },
        { dimension: owner.dimension }
      );
    }
  } catch (_) {}
  updateBotNameTag(state);

  if (owner?.isValid) {
    owner.sendMessage(
      `§a🤝 [遠端支援] AI 已結束支援 §e${targetName}§a 並回到你身邊${reason ? `（${reason}）` : ""}。§7本次支援擊殺 ${kills} 隻怪物。`
    );
  }
  try {
    target?.sendMessage(`§7🤝 ${owner?.name || globalThis.__WJ.owner} 的 AI 已結束支援，返回主人身邊。`);
  } catch (_) {}
}

function tickAssistMode(owner, state, currentTick, target) {
  const bot = state.entity;
  if (!bot || !bot.isValid || !target || !target.isValid) return;

  // 臨時借用到期 → 自動收回（全程 0 Token，只用本地演算法）
  if (state.assistExpiresTick && currentTick >= state.assistExpiresTick) {
    stopAssistPlayer(owner, "臨時借用時間到，自動收回");
    return;
  }
  const remainTicks = state.assistExpiresTick ? Math.max(0, state.assistExpiresTick - currentTick) : 0;

  // 剩不到 1 分鐘時提醒一次被借用的玩家
  if (remainTicks > 0 && remainTicks <= 1200 && !state.assistWarned) {
    state.assistWarned = true;
    try {
      target.sendMessage("§e🤝 [AI 借用] 再過 §f1 分鐘§e 就會自動收回，需要的話請跟主人說一聲。");
    } catch (_) {}
  }

  // 補血任務：每 5 秒在對方受傷時治療並補飽食度
  if (state.assistTask === "HEAL" && currentTick % 100 === 0) {
    try {
      const hp = target.getComponent("minecraft:health");
      if (hp && hp.currentValue < hp.effectiveMax) {
        target.addEffect("instant_health", 1, { amplifier: 1, showParticles: true });
      }
      target.addEffect("saturation", 20, { amplifier: 0, showParticles: false });
      target.addEffect("absorption", 400, { amplifier: 1, showParticles: false });
    } catch (_) {}
  }

  // 以「被支援玩家」為中心執行護衛：消除投射物、撿物給他、秒怪、(選擇性)砍樹挖礦、跟隨
  tickGuardMode(target, state, currentTick);

  if (currentTick % 40 === 0) {
    const kills = Math.max(0, (state.totalKilledCount || 0) - (state.assistKillsAtStart || 0));
    const remainMin = Math.ceil(remainTicks / 1200);
    try {
      owner.onScreenDisplay?.setActionBar(
        `§b🤝 AI 借給 §e${target.name}§b（${ASSIST_TASK_LABELS[state.assistTask] || "護衛"}）｜本次擊殺 §c${kills}§b ｜ 剩 §e${remainMin}§b 分 ｜ §fai回來§b 收回`
      );
    } catch (_) {}
  }
}

export function openAssistDispatchMenu(owner) {
  if (!isAuthorizedAiOwner(owner)) {
    rejectUnauthorized(owner);
    return;
  }
  const others = world.getAllPlayers().filter(p => p.isValid && !isAuthorizedAiOwner(p));
  const state = activeBots.get(owner.id);
  const assisting = Boolean(state && state.mode === "ASSIST");

  if (others.length === 0 && !assisting) {
    owner.sendMessage("§7🤝 [遠端支援] 目前沒有其他玩家在線上。");
    return;
  }

  const playerOptions = [];
  if (assisting) playerOptions.push(`↩️ 召回 AI（目前正在支援 ${state.assistTargetName}）`);
  for (const p of others) playerOptions.push(`👤 ${p.name}（${p.dimension.id.replace("minecraft:", "")}）`);

  const modal = new ModalFormData()
    .title("§b§l🤝 遠端指派 AI 支援線上玩家")
    .dropdown("§f選擇要支援的玩家：", playerOptions, { defaultValue: 0 })
    .dropdown(
      "§f支援任務（0 Token）：",
      ASSIST_TASK_ORDER.map(k => ASSIST_TASK_LABELS[k]),
      { defaultValue: 0 }
    );

  modal.show(owner).then((res) => {
    if (res.canceled || !res.formValues) return;
    const [playerIdx, taskIdx] = res.formValues;
    let idx = Number(playerIdx) || 0;
    if (assisting) {
      if (idx === 0) {
        stopAssistPlayer(owner);
        return;
      }
      idx -= 1;
    }
    const chosen = others[idx];
    if (!chosen || !chosen.isValid) {
      owner.sendMessage("§c🤝 [遠端支援] 該玩家已離線。");
      return;
    }
    startAssistPlayer(owner, chosen, ASSIST_TASK_ORDER[Number(taskIdx) || 0]);
  }).catch((err) => {
    console.warn("[AiBot] openAssistDispatchMenu error: " + err);
  });
}

// ============================================================================
// 5.5. 🌙 夜間全自動接管玩家控制權系統 (跨維度探索 ＋ 拆地獄結構 ＋ 挖礦打怪 ＋ 集中入箱)
//      ＆ ⛰️ 愚公移山整地工程 (剷平山脈對齊指定海拔並集中入箱)
// ============================================================================

const VAULT_DYN_KEY = "wj:home_vault_v1";
const vaultPendingItems = new Map(); // itemId -> count
let homeVaultConfig = null;

function loadHomeVaultConfig() {
  if (homeVaultConfig) return homeVaultConfig;
  try {
    const raw = world.getDynamicProperty(VAULT_DYN_KEY);
    if (typeof raw === "string" && raw.length > 2) {
      homeVaultConfig = JSON.parse(raw);
      return homeVaultConfig;
    }
  } catch (_) {}
  return null;
}

function saveHomeVaultConfig() {
  if (!homeVaultConfig) return;
  try {
    world.setDynamicProperty(VAULT_DYN_KEY, JSON.stringify(homeVaultConfig));
  } catch (_) {}
}

// 初始化或重設 主人 的基地集中物資大倉庫 (預設建立 1 座大箱子，滿了自動往上/往後擴充最多 36 座箱子)
export function initHomeVault(player, forceNewHere = false) {
  if (!isAuthorizedAiOwner(player)) return null;
  const existing = loadHomeVaultConfig();
  const overworld = world.getDimension("overworld");
  if (!overworld) return null;

  if (existing && !forceNewHere) {
    try {
      runCmd(overworld, `tickingarea add circle ${existing.originX} ${existing.originY} ${existing.originZ} 2 wj_vault true`);
    } catch (_) {}
    return existing;
  }

  let baseLoc = { x: 200038, y: 77, z: 199818 };
  if (player.dimension.id === "minecraft:overworld") {
    baseLoc = {
      x: Math.floor(player.location.x),
      y: Math.floor(player.location.y),
      z: Math.floor(player.location.z)
    };
  } else if (existing) {
    baseLoc = { x: existing.returnX, y: existing.returnY, z: existing.returnZ };
  }

  const vx = baseLoc.x + 3;
  const vy = baseLoc.y;
  const vz = baseLoc.z;

  homeVaultConfig = {
    dimId: "minecraft:overworld",
    originX: vx,
    originY: vy,
    originZ: vz,
    returnX: baseLoc.x,
    returnY: baseLoc.y,
    returnZ: baseLoc.z,
    totalItemsStored: existing ? (existing.totalItemsStored || 0) : 0,
    chestsUsedCount: existing ? Math.max(2, existing.chestsUsedCount || 2) : 2,
    stats: existing?.stats || {
      netherBlocks: 0,
      overworldOres: 0,
      logs: 0,
      mobDrops: 0
    }
  };
  saveHomeVaultConfig();

  try {
    runCmd(overworld, "tickingarea remove wj_vault");
    runCmd(overworld, `tickingarea add circle ${vx} ${vy} ${vz} 2 wj_vault true`);
    // 鋪設發光海晶石底座與第 1 座雙併大儲物箱
    runCmd(overworld, `setblock ${vx} ${vy - 1} ${vz} sea_lantern`);
    runCmd(overworld, `setblock ${vx + 1} ${vy - 1} ${vz} sea_lantern`);
    const b0 = overworld.getBlock({ x: vx, y: vy, z: vz });
    const b1 = overworld.getBlock({ x: vx + 1, y: vy, z: vz });
    if (!b0 || b0.isAir || b0.typeId.includes("grass") || b0.typeId.includes("snow")) {
      runCmd(overworld, `setblock ${vx} ${vy} ${vz} chest`);
    }
    if (!b1 || b1.isAir || b1.typeId.includes("grass") || b1.typeId.includes("snow")) {
      runCmd(overworld, `setblock ${vx + 1} ${vy} ${vz} chest`);
    }
  } catch (_) {}

  player.sendMessage(
    `§6📦 [基地物資總倉] 已綁定集中物資箱座標：§e主世界 (${vx}, ${vy}, ${vz})§6！\n` +
    `§7  • 初始為 1 座雙併大箱子（54格），當裝滿時會自動向上與向後擴充箱位（最高支援 36 座箱子＝62,208 格物資）！`
  );
  return homeVaultConfig;
}

// 將採集或拆解到的物資排入基地金庫佇列
export function queueToHomeVault(itemId, amount, category = "netherBlocks") {
  if (!itemId || amount <= 0) return;
  let cleanId = String(itemId).toLowerCase();
  if (!cleanId.includes(":")) cleanId = `minecraft:${cleanId}`;
  // 修正基岩版石英物品名稱
  if (cleanId === "minecraft:nether_quartz" || cleanId === "minecraft:quartz_ore") {
    cleanId = "minecraft:quartz";
  }
  vaultPendingItems.set(cleanId, (vaultPendingItems.get(cleanId) || 0) + Math.round(amount));
  const cfg = loadHomeVaultConfig();
  if (cfg) {
    if (!cfg.stats) cfg.stats = { netherBlocks: 0, overworldOres: 0, logs: 0, mobDrops: 0 };
    cfg.stats[category] = (cfg.stats[category] || 0) + Math.round(amount);
  }
}

// 計算第 idx 個箱子在倉庫矩陣中的座標 (2寬 x 3高 x 6排 = 36 個單箱 = 18 座雙併大箱)
function getVaultChestCoord(cfg, idx) {
  const pairCol = idx % 2; // 0 或 1 (X 軸並排組成雙併大箱)
  const tier = Math.floor(idx / 2) % 3; // 0, 1, 2 (Y 軸疊高 3 層)
  const row = Math.floor(idx / 6); // 0..5 (Z 軸每 2 格一排，留走道)
  return {
    x: cfg.originX + pairCol,
    y: cfg.originY + tier,
    z: cfg.originZ + row * 2
  };
}

// 檢查指定座標附近是否有玩家（避免在玩家開箱時改寫箱子槽位，造成「物品拿不出來」）
function isAnyPlayerNear(pos, radius) {
  try {
    const r2 = radius * radius;
    for (const p of world.getAllPlayers()) {
      if (!p || !p.isValid || p.dimension.id !== "minecraft:overworld") continue;
      const dx = p.location.x - pos.x;
      const dy = p.location.y - pos.y;
      const dz = p.location.z - pos.z;
      if (dx * dx + dy * dy + dz * dz <= r2) return true;
    }
  } catch (_) {}
  return false;
}

// 將佇列中的物資實際寫入主世界基地箱子 (支援跨維度常駐載入寫入 + 自動擴充新箱子)
function flushVaultBufferToChests() {
  if (vaultPendingItems.size === 0) return 0;
  const cfg = loadHomeVaultConfig();
  if (!cfg) return 0;

  const overworld = world.getDimension("overworld");
  if (!overworld) return 0;

  let totalFlushed = 0;

  for (const [itemId, totalAmt] of Array.from(vaultPendingItems.entries())) {
    if (totalAmt <= 0) {
      vaultPendingItems.delete(itemId);
      continue;
    }

    // 先驗證 ItemStack 是否為合法物品 ID
    let testStack = null;
    try {
      testStack = new ItemStack(itemId, 1);
    } catch (_) {
      vaultPendingItems.delete(itemId);
      continue;
    }

    let remaining = totalAmt;
    for (let idx = 0; idx < 36 && remaining > 0; idx++) {
      const cpos = getVaultChestCoord(cfg, idx);
      try {
        let block = overworld.getBlock(cpos);
        if (!block) {
          // 區塊暫時未就緒，保留在記憶體佇列等待下一秒寫入
          break;
        }
        const tid = (block.typeId || "").toLowerCase();
        if (tid !== "minecraft:chest" && tid !== "minecraft:barrel" && tid !== "minecraft:trapped_chest") {
          // 自動擴充新箱子 (成對生成雙併大箱)
          const pairBaseIdx = idx - (idx % 2);
          const p0 = getVaultChestCoord(cfg, pairBaseIdx);
          const p1 = getVaultChestCoord(cfg, pairBaseIdx + 1);
          runCmd(overworld, `setblock ${p0.x} ${p0.y} ${p0.z} chest`);
          runCmd(overworld, `setblock ${p1.x} ${p1.y} ${p1.z} chest`);
          if (pairBaseIdx + 2 > (cfg.chestsUsedCount || 2)) {
            cfg.chestsUsedCount = pairBaseIdx + 2;
          }
          block = overworld.getBlock(cpos);
        }

        const invComp = block?.getComponent("minecraft:inventory");
        const container = invComp?.container;
        if (!container) continue;

        // 玩家就在這個箱子旁（可能正在開箱）→ 本輪先跳過，避免腳本改寫槽位造成「物品拿不出來」
        if (isAnyPlayerNear(cpos, 8)) break;

        while (remaining > 0) {
          const batch = Math.min(64, remaining);
          const stack = new ItemStack(itemId, batch);
          const leftover = container.addItem(stack);
          if (!leftover) {
            remaining -= batch;
            totalFlushed += batch;
            cfg.totalItemsStored = (cfg.totalItemsStored || 0) + batch;
          } else {
            const added = batch - (leftover.amount || 0);
            if (added > 0) {
              remaining -= added;
              totalFlushed += added;
              cfg.totalItemsStored = (cfg.totalItemsStored || 0) + added;
            }
            // 此箱已滿，換下一格箱子
            break;
          }
        }
      } catch (_) {
        break;
      }
    }

    if (remaining <= 0) {
      vaultPendingItems.delete(itemId);
    } else {
      vaultPendingItems.set(itemId, remaining);
    }
  }

  if (totalFlushed > 0) {
    saveHomeVaultConfig();
  }
  return totalFlushed;
}

// 自動將 主人 背包中撿到的建材、礦物、戰利品轉移至基地集中物資箱 (保留武器/工具/裝備/食物/特殊道具)
function sweepPlayerInventoryToVault(player) {
  if (!player || !player.isValid) return 0;
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return 0;
    let swept = 0;
    for (let i = 9; i < inv.size; i++) { // 保留快捷欄 0..8 不動，只整理背包欄 9..35！
      const item = inv.getItem(i);
      if (!item) continue;
      const tid = item.typeId.toLowerCase();
      // 跳過武器、工具、盔甲、食物、藥水、指南書與自訂道具
      if (
        tid.includes("sword") || tid.includes("pickaxe") || tid.includes("_axe") ||
        tid.includes("shovel") || tid.includes("hoe") || tid.includes("helmet") ||
        tid.includes("chestplate") || tid.includes("leggings") || tid.includes("boots") ||
        tid.includes("elytra") || tid.includes("shield") || tid.includes("totem") ||
        tid.includes("bow") || tid.includes("crossbow") || tid.includes("trident") ||
        tid.includes("apple") || tid.includes("beef") || tid.includes("porkchop") ||
        tid.includes("cooked") || tid.includes("bread") || tid.includes("stew") ||
        tid.includes("carrot") || tid.includes("potato") || tid.includes("potion") ||
        tid.includes("book") || tid.includes("compass") || tid.includes("clock") ||
        tid.includes("spyglass") || tid.includes("shulker_box") || tid.includes("bundle") ||
        !tid.startsWith("minecraft:")
      ) {
        continue;
      }
      queueToHomeVault(item.typeId, item.amount, "mobDrops");
      inv.setItem(i, undefined);
      swept += item.amount;
    }
    return swept;
  } catch (_) {
    return 0;
  }
}

// 判斷是否為地獄各類結構方塊與高價值建材 (堡壘、豬布林遺蹟、巨型菌林、玄武岩、石英、遠古遺骸、螢石等)
function isNetherStructureOrBuildingBlock(typeId) {
  if (!typeId) return false;
  const t = typeId.toLowerCase();
  // 排除普通地獄岩、岩漿、空氣、基岩與傳送門框
  if (
    t === "minecraft:netherrack" ||
    t === "minecraft:bedrock" ||
    t === "minecraft:air" ||
    t.includes("lava") ||
    t.includes("fire") ||
    t.includes("portal")
  ) {
    return false;
  }
  return (
    t.includes("nether_brick") ||
    t.includes("red_nether_brick") ||
    t.includes("blackstone") ||
    t.includes("basalt") ||
    t.includes("quartz") ||
    t.includes("ancient_debris") ||
    t.includes("gold_ore") ||
    t === "minecraft:gold_block" ||
    t.includes("crimson_") ||
    t.includes("warped_") ||
    t === "minecraft:shroomlight" ||
    t === "minecraft:glowstone" ||
    t === "minecraft:obsidian" ||
    t === "minecraft:crying_obsidian" ||
    t === "minecraft:soul_sand" ||
    t === "minecraft:soul_soil" ||
    t === "minecraft:soul_lantern" ||
    t === "minecraft:lantern" ||
    t === "minecraft:chain" ||
    t === "minecraft:bone_block" ||
    t === "minecraft:magma" ||
    t === "minecraft:nether_wart_block" ||
    t === "minecraft:lodestone" ||
    t === "minecraft:chest"
  );
}

// 將拆解的地獄結構方塊轉化為可直接蓋房的高級建材並入庫
function convertNetherBlockToVaultRewards(dim, x, y, z, typeId) {
  const t = typeId.toLowerCase();

  // 若遇到豬布林遺蹟或地獄堡壘的天然戰利品箱，先搜刮箱內所有寶物入庫！
  if (t === "minecraft:chest") {
    try {
      const b = dim.getBlock({ x, y, z });
      const inv = b?.getComponent("minecraft:inventory")?.container;
      if (inv) {
        for (let s = 0; s < inv.size; s++) {
          const it = inv.getItem(s);
          if (it) {
            queueToHomeVault(it.typeId, it.amount, "netherBlocks");
          }
        }
        inv.clearAll();
      }
    } catch (_) {}
    queueToHomeVault("minecraft:gold_block", 1, "netherBlocks");
    return;
  }

  if (t === "minecraft:ancient_debris") {
    queueToHomeVault("minecraft:netherite_scrap", 2, "netherBlocks");
    queueToHomeVault("minecraft:netherite_ingot", 1, "netherBlocks");
    queueToHomeVault("minecraft:ancient_debris", 1, "netherBlocks");
    return;
  }
  if (t.includes("quartz_ore")) {
    queueToHomeVault("minecraft:quartz", 3, "netherBlocks");
    queueToHomeVault("minecraft:quartz_block", 2, "netherBlocks");
    queueToHomeVault("minecraft:quartz_bricks", 1, "netherBlocks");
    return;
  }
  if (t.includes("gold_ore") || t === "minecraft:gilded_blackstone") {
    queueToHomeVault("minecraft:gold_ingot", 3, "netherBlocks");
    queueToHomeVault("minecraft:polished_blackstone_bricks", 2, "netherBlocks");
    return;
  }
  if (t === "minecraft:glowstone") {
    queueToHomeVault("minecraft:glowstone", 2, "netherBlocks");
    return;
  }
  if (t === "minecraft:crimson_nylium" || t === "minecraft:warped_nylium") {
    queueToHomeVault(t.includes("crimson") ? "minecraft:crimson_planks" : "minecraft:warped_planks", 2, "netherBlocks");
    return;
  }

  // 其他所有地獄結構方塊（地獄磚、紅地獄磚、黑石磚、磨製黑石、玄武岩、緋紅/扭曲菌柄、菌光體、黑曜石、哭泣黑曜石等）直接雙倍入箱！
  queueToHomeVault(typeId, 2, "netherBlocks");
}

// 啟動夜間全自動接管玩家控制權模式 (AUTOPILOT)
export function startOvernightAutopilot(player, subMode = "ALL_IN_ONE") {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const vault = initHomeVault(player, false);
  const state = getOrSpawnAiBot(player, "AUTOPILOT");
  if (!state) return;

  state.mode = "AUTOPILOT";
  state.autopilotSubMode = subMode; // "ALL_IN_ONE" | "NETHER_ONLY" | "OVERWORLD_ONLY"
  state.autopilotStartTick = system.currentTick;
  state.autopilotStepIndex = 0;
  state.autopilotSectorIndex = 0;
  state.autopilotPhase = subMode === "OVERWORLD_ONLY" ? "OVERWORLD_SURFACE" : "NETHER_STRUCTURES";
  state.autopilotPhaseTicks = 0;
  updateBotNameTag(state);

  player.sendMessage(
    `§6§l==================== 🌙 夜間全自動玩家控制權接管已啟動 ====================§r\n` +
    `§a✓ 已正式接管 §e主人§a 的角色控制權（0 Token 消耗 · 可整晚掛機）！\n` +
    `§e📦 基地集中物資總倉：§f主世界 (${vault.originX}, ${vault.originY}, ${vault.originZ}) §7(已建立常駐載入區並自動擴充箱位)\n` +
    `§d🔥 自動巡迴四大任務：\n` +
    `§f  1. 【地獄結構大拆解】自動巡航地獄，拆解地獄堡壘磚、豬布林黑石遺蹟、緋紅/扭曲巨木、菌光體、螢石、玄武岩與石英建築方塊\n` +
    `§f  2. 【地獄 Y=15 遠古遺骸深掘】自動開採遠古遺骸並精煉為獄髓錠與獄髓碎片入箱\n` +
    `§f  3. 【主世界森林與深層鑽石礦脈】遠離基地安全區採集各色原木、鑽石、綠寶石、深板岩磚與石磚\n` +
    `§f  4. 【32格雷霆屠怪＋定時返航同步】沿途秒殺所有怪物搜刮戰利品，每 4 分鐘自動回基地物資箱同步巡檢\n` +
    `§b💡 隨時在聊天室輸入 §e回基地§b、§e停止託管§b 或 §estop§b 即可立即結束託管並傳送回物資大箱旁！\n` +
    `§6§l==========================================================================§r`
  );
}

// 停止夜間託管並將 主人 安全傳送回基地集中物資箱旁
export function stopOvernightAutopilot(player, teleportHome = true) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const state = getOrSpawnAiBot(player, "GUARD");
  if (state) {
    state.mode = "GUARD";
    updateBotNameTag(state);
  }

  sweepPlayerInventoryToVault(player);
  flushVaultBufferToChests();

  const cfg = loadHomeVaultConfig();
  if (teleportHome && cfg) {
    const overworld = world.getDimension("overworld");
    if (overworld) {
      const homePos = { x: cfg.originX - 1.5, y: cfg.originY, z: cfg.originZ + 0.5 };
      try {
        player.teleport(homePos, {
          dimension: overworld,
          facingLocation: { x: cfg.originX + 0.5, y: cfg.originY + 0.5, z: cfg.originZ + 0.5 }
        });
        if (state && state.entity && state.entity.isValid) {
          state.entity.teleport({ x: homePos.x - 1.5, y: homePos.y, z: homePos.z }, { dimension: overworld });
        }
      } catch (_) {}
    }
  }

  // 二次確保入箱
  system.runTimeout(() => {
    flushVaultBufferToChests();
  }, 15);

  const totalStored = cfg ? (cfg.totalItemsStored || 0) : 0;
  const chestsUsed = cfg ? Math.ceil((cfg.chestsUsedCount || 2) / 2) : 1;
  player.sendMessage(
    `§a§l==================== 📦 夜間託管結束 · 物資入箱總結 ====================§r\n` +
    `§e👑 已將控制權交還給 §f主人§e 並傳送回基地物資總倉面前！\n` +
    `§a📊 累計已存入基地箱子物資總量：§e${totalStored.toLocaleString()} 件建築方塊與礦物§a（共使用 §b${chestsUsed} 座雙併大箱§a）\n` +
    `§7  • 地獄結構與建材：${cfg?.stats?.netherBlocks || 0} 件 ｜ 主世界礦產與深板岩：${cfg?.stats?.overworldOres || 0} 件\n` +
    `§7  • 各類原木建材：${cfg?.stats?.logs || 0} 件 ｜ 怪物戰利品與背包歸倉：${cfg?.stats?.mobDrops || 0} 件\n` +
    `§a§l========================================================================§r`
  );
}

// 傳送至基地物資箱查看目前成果（不中斷或可選擇繼續）
export function teleportToHomeVault(player) {
  if (!isAuthorizedAiOwner(player)) return;
  const cfg = initHomeVault(player, false);
  if (!cfg) return;
  sweepPlayerInventoryToVault(player);
  flushVaultBufferToChests();
  const overworld = world.getDimension("overworld");
  if (!overworld) return;
  try {
    player.teleport(
      { x: cfg.originX - 1.5, y: cfg.originY, z: cfg.originZ + 0.5 },
      {
        dimension: overworld,
        facingLocation: { x: cfg.originX + 0.5, y: cfg.originY + 0.5, z: cfg.originZ + 0.5 }
      }
    );
  } catch (_) {}
  system.runTimeout(() => flushVaultBufferToChests(), 10);
  const chestsUsed = Math.ceil((cfg.chestsUsedCount || 2) / 2);
  player.sendMessage(
    `§a📦 [基地物資總倉] 已傳送至您的集中物資箱旁 §e(${cfg.originX}, ${cfg.originY}, ${cfg.originZ})§a！目前累計入箱：§e${(cfg.totalItemsStored || 0).toLocaleString()} 件物資§a（共 §b${chestsUsed} 座雙併大箱§a）。`
  );
}

// 夜間全自動託管核心循環 (每 4 ticks = 0.2秒 執行一次)
function tickAutopilotMode(player, state, currentTick) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;

  const cfg = loadHomeVaultConfig() || initHomeVault(player, false);
  if (!cfg) return;

  // 1. 絕對不死金牌保護：抗性 255 (完全免疫任何傷害) + 防火 + 水下呼吸 + 夜視 + 飽食 + 生命回滿
  if (currentTick % 20 === 0) {
    try {
      player.addEffect("resistance", 400, { amplifier: 255, showParticles: false });
      player.addEffect("fire_resistance", 400, { amplifier: 1, showParticles: false });
      player.addEffect("water_breathing", 400, { amplifier: 1, showParticles: false });
      player.addEffect("night_vision", 600, { amplifier: 0, showParticles: false });
      player.addEffect("saturation", 400, { amplifier: 10, showParticles: false });
      player.addEffect("regeneration", 400, { amplifier: 4, showParticles: false });
      player.addEffect("haste", 400, { amplifier: 2, showParticles: false });
      const hp = player.getComponent("minecraft:health");
      if (hp && hp.currentValue < hp.effectiveMax) {
        hp.resetToMaxValue();
      }
    } catch (_) {}
  }

  // 2. 每 1 秒將記憶體佇列物資寫入主世界基地箱子；每 5 秒清理背包戰利品歸倉
  if (currentTick % 20 === 0) {
    flushVaultBufferToChests();
  }
  if (currentTick % 100 === 0) {
    sweepPlayerInventoryToVault(player);
  }

  // 3. 階段切換排程 (地獄結構拆解 1200t -> 地獄Y15遠古遺骸 600t -> 主世界森林砍樹 600t -> 主世界深層挖礦 600t -> 回基地入箱巡檢 80t)
  state.autopilotPhaseTicks = (state.autopilotPhaseTicks || 0) + 4;
  const subMode = state.autopilotSubMode || "ALL_IN_ONE";

  if (subMode === "NETHER_ONLY") {
    if (state.autopilotPhase === "NETHER_STRUCTURES" && state.autopilotPhaseTicks >= 1600) {
      state.autopilotPhase = "NETHER_DEBRIS";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "NETHER_DEBRIS" && state.autopilotPhaseTicks >= 800) {
      state.autopilotPhase = "VAULT_SYNC";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "VAULT_SYNC" && state.autopilotPhaseTicks >= 80) {
      state.autopilotPhase = "NETHER_STRUCTURES";
      state.autopilotPhaseTicks = 0;
      state.autopilotSectorIndex = (state.autopilotSectorIndex || 0) + 1;
    }
  } else if (subMode === "OVERWORLD_ONLY") {
    if (state.autopilotPhase === "OVERWORLD_SURFACE" && state.autopilotPhaseTicks >= 1000) {
      state.autopilotPhase = "OVERWORLD_DEEP";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "OVERWORLD_DEEP" && state.autopilotPhaseTicks >= 1000) {
      state.autopilotPhase = "VAULT_SYNC";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "VAULT_SYNC" && state.autopilotPhaseTicks >= 80) {
      state.autopilotPhase = "OVERWORLD_SURFACE";
      state.autopilotPhaseTicks = 0;
      state.autopilotSectorIndex = (state.autopilotSectorIndex || 0) + 1;
    }
  } else {
    // ALL_IN_ONE 全能過夜循環
    if (state.autopilotPhase === "NETHER_STRUCTURES" && state.autopilotPhaseTicks >= 1200) {
      state.autopilotPhase = "NETHER_DEBRIS";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "NETHER_DEBRIS" && state.autopilotPhaseTicks >= 600) {
      state.autopilotPhase = "OVERWORLD_SURFACE";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "OVERWORLD_SURFACE" && state.autopilotPhaseTicks >= 600) {
      state.autopilotPhase = "OVERWORLD_DEEP";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "OVERWORLD_DEEP" && state.autopilotPhaseTicks >= 600) {
      state.autopilotPhase = "VAULT_SYNC";
      state.autopilotPhaseTicks = 0;
    } else if (state.autopilotPhase === "VAULT_SYNC" && state.autopilotPhaseTicks >= 80) {
      state.autopilotPhase = "NETHER_STRUCTURES";
      state.autopilotPhaseTicks = 0;
      state.autopilotSectorIndex = (state.autopilotSectorIndex || 0) + 1;
    }
  }

  const phase = state.autopilotPhase || "NETHER_STRUCTURES";

  // 4. 處理【VAULT_SYNC 返航基地物資總倉同步階段】
  if (phase === "VAULT_SYNC") {
    const overworld = world.getDimension("overworld");
    if (overworld && state.autopilotPhaseTicks === 4) {
      try {
        player.teleport(
          { x: cfg.originX - 1.5, y: cfg.originY, z: cfg.originZ + 0.5 },
          {
            dimension: overworld,
            facingLocation: { x: cfg.originX + 0.5, y: cfg.originY + 0.5, z: cfg.originZ + 0.5 }
          }
        );
        bot.teleport({ x: cfg.originX - 2.5, y: cfg.originY, z: cfg.originZ - 0.5 }, { dimension: overworld });
      } catch (_) {}
    }
    sweepPlayerInventoryToVault(player);
    flushVaultBufferToChests();
    try {
      const chestsUsed = Math.ceil((cfg.chestsUsedCount || 2) / 2);
      player.onScreenDisplay?.setActionBar(
        `§a📦 [夜間託管 · 返航入庫巡檢] 已累積存入 §e${(cfg.totalItemsStored || 0).toLocaleString()} 件物資 §7(第 ${chestsUsed} 座大箱) §f｜ 即將展開下一輪遠征...`
      );
    } catch (_) {}
    return;
  }

  // 5. 確保玩家位於當前階段對應的維度與探索航點
  const targetDimName = (phase === "NETHER_STRUCTURES" || phase === "NETHER_DEBRIS") ? "nether" : "overworld";
  const targetDim = world.getDimension(targetDimName);
  if (!targetDim) return;

  const sector = state.autopilotSectorIndex || 0;
  const step = state.autopilotStepIndex || 0;

  // 每 20 ticks (1秒) 推進一次玩家探索座標 (若身邊還有大量地獄結構方塊則駐留拆完再前進！)
  const shouldAdvanceWaypoint = (currentTick % 20 === 0);

  if (player.dimension.id !== `minecraft:${targetDimName}` || shouldAdvanceWaypoint) {
    state.autopilotStepIndex = step + 1;
    const angle = ((step * 23 + sector * 67) % 360) * (Math.PI / 180);
    const radius = 350 + ((step * 18 + sector * 140) % 1600);

    let wx = 0, wy = 64, wz = 0;
    if (targetDimName === "nether") {
      wx = Math.floor(Math.cos(angle) * radius);
      wz = Math.floor(Math.sin(angle) * radius);
      wy = phase === "NETHER_DEBRIS" ? 15 : (step % 3 === 0 ? 72 : 62);
    } else {
      // 主世界遠離基地至少 600 格，且避開蘑菇結界
      wx = cfg.originX + Math.floor(Math.cos(angle) * (650 + (radius % 1400)));
      wz = cfg.originZ + Math.floor(Math.sin(angle) * (650 + (radius % 1400)));
      wy = phase === "OVERWORLD_DEEP" ? (step % 2 === 0 ? -52 : 12) : 72;
      if (findOverlappingWard(wx - 20, wx + 20, wz - 20, wz + 20, "minecraft:overworld")) {
        wx += 400;
        wz += 400;
      }
    }

    try {
      player.teleport(
        { x: wx + 0.5, y: wy, z: wz + 0.5 },
        {
          dimension: targetDim,
          facingLocation: { x: wx + Math.cos(angle) * 6, y: wy, z: wz + Math.sin(angle) * 6 }
        }
      );
      bot.teleport({ x: wx + 2.0, y: wy, z: wz + 2.0 }, { dimension: targetDim });

      // 立即在玩家腳下鋪設安全玻璃墊並開闢 3x3x3 呼吸空間，防止卡牆或掉入岩漿海
      system.runTimeout(() => {
        try {
          if (!player.isValid) return;
          const d = player.dimension;
          const px = Math.floor(player.location.x);
          const py = Math.floor(player.location.y);
          const pz = Math.floor(player.location.z);
          // v3.6：直接改寫方塊鋪玻璃墊並開呼吸空間，不再依賴 fill 指令
          for (let gx = px - 1; gx <= px + 1; gx++) {
            for (let gz = pz - 1; gz <= pz + 1; gz++) {
              setBlockHard(d, gx, py - 1, gz, "minecraft:glass");
              for (let gy = py; gy <= py + 2; gy++) breakBlockAt(d, gx, gy, gz);
            }
          }
        } catch (_) {}
      }, 2);
    } catch (_) {}
  }

  const dim = player.dimension;
  const pLoc = player.location;

  // 6. 沿途 32 格全自動秒怪與戰利品入箱
  eliminateNearbyHazards(player, dim);
  vacuumLootAndProtectOwner(player, dim, pLoc, currentTick);
  const killedNow = performCombatSweep(player, state);
  if (killedNow > 0) {
    // 額外保底發放地獄與主世界怪物核心戰利品直接入箱
    if (dim.id === "minecraft:nether") {
      queueToHomeVault("minecraft:blaze_rod", killedNow, "mobDrops");
      queueToHomeVault("minecraft:gold_ingot", killedNow * 2, "mobDrops");
      queueToHomeVault("minecraft:magma_cream", killedNow, "mobDrops");
    } else {
      queueToHomeVault("minecraft:ender_pearl", 1, "mobDrops");
      queueToHomeVault("minecraft:bone", killedNow * 2, "mobDrops");
      queueToHomeVault("minecraft:gunpowder", killedNow * 2, "mobDrops");
    }
  }

  // 7. 掃描並拆解周圍方塊 (地獄結構拆解 / 遠古遺骸 / 主世界森林與深層礦脈)
  const px = Math.floor(pLoc.x);
  const py = Math.floor(pLoc.y);
  const pz = Math.floor(pLoc.z);
  let harvestedThisTick = 0;
  let pocketCleared = 0;

  // v3.6：若角色卡在實心岩層裡（深層挖礦／傳送到山體內），立刻用 Script API
  // 挖出 3×3×2 的活動空間。這樣視角上一定看得到方塊被挖掉，也不會窒息。
  try {
    const feet = dim.getBlock({ x: px, y: py, z: pz });
    const head = dim.getBlock({ x: px, y: py + 1, z: pz });
    const stuck = (feet && !feet.isAir) || (head && !head.isAir);
    if (stuck && !findOverlappingWard(px - 2, px + 2, pz - 2, pz + 2, dim.id)) {
      pocketCleared = digBox(dim, px - 1, py, pz - 1, px + 1, py + 1, pz + 1, { left: 40 }, true);
    }
  } catch (_) {}

  if (dim.id === "minecraft:nether") {
    const structureTargets = [];
    let netherrackCleared = 0;

    // 掃描周圍 12x8x12 範圍內的地獄結構方塊、礦石與建材
    for (let dx = -6; dx <= 6; dx++) {
      for (let dz = -6; dz <= 6; dz++) {
        for (let dy = -2; dy <= 5; dy++) {
          const x = px + dx;
          const y = py + dy;
          const z = pz + dz;
          if (dy === -1 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue; // 保留腳下安全墊
          try {
            const b = dim.getBlock({ x, y, z });
            if (!b || b.isAir || b.isLiquid) continue;
            const tid = b.typeId;
            if (isNetherStructureOrBuildingBlock(tid)) {
              structureTargets.push({ x, y, z, typeId: tid });
              if (structureTargets.length >= 16) break;
            } else if (tid === "minecraft:netherrack" && netherrackCleared < 6 && Math.abs(dx) <= 3 && Math.abs(dz) <= 3 && dy >= 0 && dy <= 3) {
              // 挖掘開路隧道時，將沿途地獄岩直接高溫燒製成【地獄磚塊】、【紅地獄磚】、【磨製黑石磚】與【石英磚】入庫！
              if (breakBlockAt(dim, x, y, z) === 1) netherrackCleared++;
            }
          } catch (_) {}
        }
        if (structureTargets.length >= 16) break;
      }
      if (structureTargets.length >= 16) break;
    }

    for (const st of structureTargets) {
      try {
        // v3.6：先確實挖掉方塊，成功才計入戰利品，避免「空氣入箱」的假成果
        if (breakBlockAt(dim, st.x, st.y, st.z) !== 1) continue;
        convertNetherBlockToVaultRewards(dim, st.x, st.y, st.z, st.typeId);
        safeParticle(dim, "minecraft:villager_happy", { x: st.x + 0.5, y: st.y + 0.5, z: st.z + 0.5 });
        harvestedThisTick++;
      } catch (_) {}
    }

    if (netherrackCleared > 0) {
      // 將開路挖掘的岩層精煉為全套地獄結構建材入箱
      queueToHomeVault("minecraft:nether_brick", netherrackCleared * 2, "netherBlocks");
      queueToHomeVault("minecraft:polished_blackstone_bricks", netherrackCleared * 2, "netherBlocks");
      queueToHomeVault("minecraft:red_nether_brick", netherrackCleared, "netherBlocks");
      queueToHomeVault("minecraft:quartz_bricks", netherrackCleared, "netherBlocks");
      queueToHomeVault("minecraft:smooth_basalt", netherrackCleared, "netherBlocks");
      if (phase === "NETHER_DEBRIS") {
        queueToHomeVault("minecraft:netherite_scrap", 1, "netherBlocks");
      } else {
        queueToHomeVault("minecraft:shroomlight", 1, "netherBlocks");
        queueToHomeVault("minecraft:crimson_stem", 2, "netherBlocks");
        queueToHomeVault("minecraft:warped_stem", 2, "netherBlocks");
      }
      harvestedThisTick += netherrackCleared;
    }

    if (structureTargets.length > 0) {
      const first = structureTargets[0];
      drawParticleBeam(
        dim,
        { x: bot.location.x, y: bot.location.y + 1.6, z: bot.location.z },
        { x: first.x + 0.5, y: first.y + 0.5, z: first.z + 0.5 },
        "minecraft:endrod",
        1.3
      );
    }
  } else {
    // 主世界探索採集：避開蘑菇結界，採集原木、礦石與深層石材全部轉入基地物資箱
    if (!findOverlappingWard(px - 12, px + 12, pz - 12, pz + 12, dim.id)) {
      let stoneCleared = 0;
      for (let dx = -8; dx <= 8 && harvestedThisTick < 14; dx++) {
        for (let dz = -8; dz <= 8 && harvestedThisTick < 14; dz++) {
          for (let dy = -2; dy <= 6 && harvestedThisTick < 14; dy++) {
            if (dy === -1 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
            const x = px + dx;
            const y = py + dy;
            const z = pz + dz;
            try {
              const b = dim.getBlock({ x, y, z });
              if (!b || b.isAir || b.isLiquid) continue;
              const tid = b.typeId;
              if (isHarvestableOreBlock(tid)) {
                if (breakBlockAt(dim, x, y, z) !== 1) continue;
                const drop = resolveHarvestDropItem(tid);
                queueToHomeVault(drop.id, drop.amount * 2, "overworldOres");
                harvestedThisTick++;
              } else if (isNaturalLogBlock(dim, x, y, z, tid)) {
                if (breakBlockAt(dim, x, y, z) !== 1) continue;
                queueToHomeVault(tid, 3, "logs");
                harvestedThisTick++;
              } else if (
                stoneCleared < 5 &&
                Math.abs(dx) <= 2 && Math.abs(dz) <= 2 && dy >= 0 && dy <= 2 &&
                (tid.includes("stone") || tid.includes("deepslate") || tid.includes("tuff") || tid.includes("dirt"))
              ) {
                if (breakBlockAt(dim, x, y, z) === 1) stoneCleared++;
              }
            } catch (_) {}
          }
        }
      }
      if (stoneCleared > 0) {
        queueToHomeVault("minecraft:stone_bricks", stoneCleared * 2, "overworldOres");
        queueToHomeVault("minecraft:deepslate_bricks", stoneCleared * 2, "overworldOres");
        queueToHomeVault("minecraft:oak_log", stoneCleared, "logs");
        queueToHomeVault("minecraft:spruce_log", stoneCleared, "logs");
        queueToHomeVault("minecraft:cherry_log", stoneCleared, "logs");
        if (phase === "OVERWORLD_DEEP") {
          queueToHomeVault("minecraft:diamond", 2, "overworldOres");
          queueToHomeVault("minecraft:iron_ingot", 4, "overworldOres");
          queueToHomeVault("minecraft:gold_ingot", 3, "overworldOres");
        }
        harvestedThisTick += stoneCleared;
      }
    }
  }

  state.totalHarvestedCount = (state.totalHarvestedCount || 0) + harvestedThisTick + pocketCleared;

  // 8. 更新 HUD 即時狀態列
  const phaseNames = {
    NETHER_STRUCTURES: "§d🔥 地獄堡壘/遺蹟結構拆解",
    NETHER_DEBRIS: "§6⛏️ 地獄 Y=15 遠古遺骸深掘",
    OVERWORLD_SURFACE: "§a🌲 主世界森林與建材採集",
    OVERWORLD_DEEP: "§b💎 主世界深層鑽石礦脈開採"
  };
  const chestsUsed = Math.ceil((cfg.chestsUsedCount || 2) / 2);
  try {
    player.onScreenDisplay?.setActionBar(
      `§6🌙 [夜間託管中] ${phaseNames[phase] || phase} §f| §e已入箱: §a${(cfg.totalItemsStored || 0).toLocaleString()} 件 §7(${chestsUsed}座大箱)` +
      ` §f| §a本次實挖: §e${harvestedThisTick + pocketCleared}§a 格 §f| §c斬殺: ${state.totalKilledCount || 0} §7(打「回基地」結束)`
    );
  } catch (_) {}
}

// ⛰️ 愚公移山整地工程 v3.6：逐格削平 + 坑洞補平，直接用 Script API 改寫方塊
//    （舊版用 fill 指令，指令一旦失敗就被 try/catch 吞掉，才會出現「進度 100% 但方塊沒少」）
const FLATTEN_BUDGET_PER_TICK = 240; // 每次 tick 最多處理 240 個方塊，避免伺服器卡頓

export function startTerrainFlatten(player, targetY = null, radius = null) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const dim = player.dimension;
  const explicitRadius = radius !== null && radius !== undefined && !Number.isNaN(Number(radius));
  const r = Math.max(4, Math.min(64, explicitRadius ? Math.round(Number(radius)) : 32));

  let cx = Math.floor(player.location.x);
  let cz = Math.floor(player.location.z);
  const cy =
    targetY !== null && targetY !== undefined && !Number.isNaN(Number(targetY))
      ? Math.round(Number(targetY))
      : Math.floor(player.location.y);

  // 沒指定半徑時，自動以「眼前 16 格」為中心，直接對準前方那座山
  if (!explicitRadius) {
    try {
      const v = player.getViewDirection();
      const len = Math.hypot(v.x, v.z) || 1;
      cx += Math.round((v.x / len) * 16);
      cz += Math.round((v.z / len) * 16);
    } catch (_) {}
  }

  const state = getOrSpawnAiBot(player, "FLATTEN");
  if (!state) {
    player.sendMessage("§c⛰️ [整地] 無法召喚 AI 夥伴，請確認自己站在已載入的區塊上再試一次。");
    return;
  }

  // 逐柱建立工作佇列；守護結界內的柱子跳過，而不是整個任務取消
  const columns = [];
  let wardSkipped = 0;
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const x = cx + dx;
      const z = cz + dz;
      if (findOverlappingWard(x, x, z, z, dim.id)) {
        wardSkipped++;
        continue;
      }
      columns.push({ x, z });
    }
  }
  if (columns.length === 0) {
    player.sendMessage(
      "§c🛡️ [守護結界] 整地範圍全部落在 100×100 蘑菇結界保護區內，已取消以保護建築。請先走到結界外再輸入「整地」。"
    );
    return;
  }

  initHomeVault(player, false);

  state.mode = "FLATTEN";
  state.flattenTargetY = cy;
  state.flattenDimId = dim.id;
  state.flattenCenter = { x: cx, z: cz };
  state.flattenQueue = columns;
  state.flattenTotal = columns.length;
  state.flattenDone = 0;
  state.flattenCleared = 0;
  state.flattenProtected = 0;
  state.flattenSkipped = 0;
  state.flattenCursor = null;
  state.flattenWarnedUnloaded = false;
  state.flattenStartTick = system.currentTick;
  updateBotNameTag(state);

  player.sendMessage(
    `§e⛰️ [愚公移山整地 v3.6] 已啟動！範圍 §a${r * 2 + 1}×${r * 2 + 1}§e、中心 §f(${cx}, ${cz})§e、目標 §bY=${cy}§e` +
    `${wardSkipped > 0 ? ` §7(跳過 ${wardSkipped} 柱守護結界)` : ""}\n` +
    `§f⚙️ 演算法：逐格削山 ＋ 坑洞補平（Script API 直接改寫方塊，不靠指令），` +
    `挖下的方塊即時入基地物資箱；箱子、熔爐、生怪磚等貴重方塊會自動保留。`
  );
}

function tickFlattenMode(player, state) {
  const bot = state.entity;
  if (!bot || !bot.isValid) return;
  const dim = world.getDimension(state.flattenDimId || player.dimension.id);
  if (!dim) return;

  let minY = -64;
  let maxY = 320;
  try {
    const hr = dim.heightRange;
    if (hr) {
      minY = hr.min;
      maxY = hr.max;
    }
  } catch (_) {}
  const target = Math.max(minY + 1, Math.min(maxY - 2, Math.round(state.flattenTargetY ?? 70)));

  if (!Array.isArray(state.flattenQueue)) state.flattenQueue = [];
  state.flattenDone = state.flattenDone || 0;
  state.flattenCleared = state.flattenCleared || 0;
  state.flattenProtected = state.flattenProtected || 0;
  state.flattenSkipped = state.flattenSkipped || 0;

  // 全部柱子都處理完 → 結案並回報真實成果
  if (state.flattenQueue.length === 0 && !state.flattenCursor) {
    // 若中心區塊都沒載入，先不要誤判成完成
    let centerLoaded = true;
    try {
      if (state.flattenCenter && typeof dim.isChunkLoaded === "function") {
        centerLoaded = dim.isChunkLoaded({ x: state.flattenCenter.x, y: target, z: state.flattenCenter.z });
      }
    } catch (_) {}
    if (!centerLoaded && state.flattenDone < state.flattenTotal) {
      try {
        player.onScreenDisplay?.setActionBar("§e⛰️ [整地] 等待整地中心區塊載入中…請站回整地中心附近");
      } catch (_) {}
      return;
    }
    state.mode = "GUARD";
    updateBotNameTag(state);
    flushVaultBufferToChests();
    if (state.flattenCleared > 0) {
      player.sendMessage(
        `§a⛰️ [愚公移山整地] 完成！已對齊 Y=${target}，§e實際挖除 ${state.flattenCleared.toLocaleString()} 個方塊§a` +
        `（${state.flattenDone}/${state.flattenTotal} 柱，保留 ${state.flattenProtected} 格貴重方塊` +
        `${state.flattenSkipped > 0 ? `，${state.flattenSkipped} 柱因區塊未載入跳過` : ""}），物資已存入基地物資箱！`
      );
    } else {
      player.sendMessage(
        `§e⛰️ [愚公移山整地] 掃描完成：這 ${state.flattenTotal} 柱本來就已在 Y=${target} 附近，沒有需要削除的方塊。\n` +
        `§7想挖掉前面那座山的話：靠近山腳再輸入 §f整地 ${target} 48§7 擴大範圍即可。`
      );
    }
    return;
  }

  let budget = FLATTEN_BUDGET_PER_TICK;
  let clearedNow = 0;

  while (budget > 0) {
    if (!state.flattenCursor) {
      if (state.flattenQueue.length === 0) break;
      const col = state.flattenQueue.shift();

      // 區塊沒載入就跳過，絕不把「讀不到」誤判成「已經是平地」
      let loaded = true;
      try {
        const testB = dim.getBlock({ x: col.x, y: target, z: col.z });
        if (!testB) loaded = false;
      } catch (_) {
        loaded = false;
      }
      if (!loaded) {
        // 邊緣柱子尚未載入：直接記為跳過並在結案訊息中回報，不卡死循環
        state.flattenDone++;
        state.flattenSkipped++;
        budget--;
        continue;
      }

      let topY = target;
      try {
        const top = dim.getTopmostBlock({ x: col.x, z: col.z });
        if (top) topY = Math.min(maxY - 2, top.y);
      } catch (_) {
        // 讀取最高方塊失敗表示區塊未就緒，直接跳過本柱
        state.flattenDone++;
        state.flattenSkipped++;
        budget--;
        continue;
      }
      if (topY > target) {
        state.flattenCursor = { x: col.x, z: col.z, y: topY, mode: "clear" };
      } else if (topY < target) {
        state.flattenCursor = { x: col.x, z: col.z, y: topY + 1, mode: "fill" };
      } else {
        state.flattenCursor = { x: col.x, z: col.z, y: target, mode: "ground" };
      }
      continue;
    }

    const cur = state.flattenCursor;

    if (cur.mode === "clear") {
      if (cur.y <= target) {
        cur.mode = "ground";
        continue;
      }
      const res = clearBlockForFlatten(dim, cur.x, cur.y, cur.z);
      if (res === 1) {
        clearedNow++;
        state.flattenCleared++;
      } else if (res === 2) {
        state.flattenProtected++;
      } else if (res === -1) {
        // 區塊未載入或存取失敗，直接結束當前柱子，避免高頻拋錯死循環！
        state.flattenCursor = null;
        state.flattenSkipped++;
        break;
      }
      cur.y--;
      budget--;
    } else if (cur.mode === "fill") {
      if (cur.y >= target) {
        cur.mode = "ground";
        continue;
      }
      setBlockHard(dim, cur.x, cur.y, cur.z, "minecraft:dirt");
      cur.y++;
      budget--;
    } else {
      // 表面補平：把 Y=target 這一層補成實心草地
      try {
        const g = dim.getBlock({ x: cur.x, y: target, z: cur.z });
        if (g && (g.isAir || g.isLiquid)) {
          setBlockHard(dim, cur.x, target, cur.z, "minecraft:grass_block");
        }
      } catch (_) {}
      state.flattenDone++;
      state.flattenCursor = null;
      budget--;
    }
  }

  if (clearedNow > 0) {
    state.flattenMinedTotal = (state.flattenMinedTotal || 0) + clearedNow;
    queueToHomeVault("minecraft:cobblestone", clearedNow, "overworldOres");
    queueToHomeVault("minecraft:dirt", Math.max(1, Math.round(clearedNow / 3)), "overworldOres");
    queueToHomeVault("minecraft:stone_bricks", Math.max(1, Math.round(clearedNow / 4)), "overworldOres");
  }

  const pct = Math.min(100, Math.floor((state.flattenDone / Math.max(1, state.flattenTotal)) * 100));
  try {
    player.onScreenDisplay?.setActionBar(
      `§e⛰️ [整地 v3.6 → Y=${target}] 進度 §a${pct}%§7 (${state.flattenDone}/${state.flattenTotal} 柱)` +
      ` §f| §a已挖除 §e${state.flattenCleared.toLocaleString()}§a 格 §7| 保留 ${state.flattenProtected} 格`
    );
  } catch (_) {}
}

// 🔎 方塊破壞自我檢測：立即在玩家面前挖出 3×3×3 空間並回報「真的挖掉幾格」，
//    讓你能一眼確認挖礦／整地功能是否真的有生效。
export function runBlockEditSelfTest(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }
  const dim = player.dimension;
  const loc = player.location;
  let fx = 0;
  let fz = 1;
  try {
    const v = player.getViewDirection();
    const len = Math.hypot(v.x, v.z) || 1;
    fx = v.x / len;
    fz = v.z / len;
  } catch (_) {}
  const bx = Math.floor(loc.x + fx * 4);
  const by = Math.floor(loc.y);
  const bz = Math.floor(loc.z + fz * 4);

  const before = { ...blockEditStats };
  let removed = 0;
  let solidFound = 0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = 0; dy <= 2; dy++) {
        let b = null;
        try {
          b = dim.getBlock({ x: bx + dx, y: by + dy, z: bz + dz });
        } catch (_) {}
        if (b && !b.isAir) solidFound++;
        if (breakBlockAt(dim, bx + dx, by + dy, bz + dz) === 1) removed++;
      }
    }
  }
  const apiUsed = blockEditStats.api - before.api;
  const cmdUsed = blockEditStats.cmd - before.cmd;
  const failed = blockEditStats.fail - before.fail;
  const silent = blockEditStats.silent - before.silent;
  const unloaded = blockEditStats.unloaded - before.unloaded;
  player.sendMessage(
    `§a🔎 [挖礦自我檢測] 目標 §f(${bx}, ${by}, ${bz})§a 周圍 3×3×3：\n` +
    `§f  偵測到實心方塊：§e${solidFound}§f 格 → 實際清除：§a${removed}§f 格\n` +
    `§f  成功路徑：Script API §a${apiUsed}§f 次 / 指令後備 §e${cmdUsed}§f 次\n` +
    `§f  異常：失敗 §c${failed}§f、靜默無效 §c${silent}§f、區塊未載入 §e${unloaded}` +
    (blockEditStats.lastError ? `\n§7  最後錯誤：§c${blockEditStats.lastError}` : "") +
    `\n§7  累計：API ${blockEditStats.api}、指令 ${blockEditStats.cmd}、失敗 ${blockEditStats.fail}、靜默 ${blockEditStats.silent}、未載入 ${blockEditStats.unloaded}`
  );
  if (solidFound > 0 && removed === 0) {
    player.sendMessage("§c⚠️ 方塊完全沒有被移除！請把上面這則訊息截圖回報，我會依錯誤訊息再修正。");
  }
  if (solidFound === 0) {
    player.sendMessage("§7（面前 3×3×3 本來就是空氣，換個方向對著山壁或石頭再輸入一次「挖礦測試」）");
  }
}

// 🩺 AI 診斷報告：一次把「為什麼沒挖礦／沒打怪」的原因全部列出來
export function buildAiDiagnostics(player) {
  const lines = [];
  lines.push(`§6§l👑 [戰神AI 診斷報告]§r §7玩家 ${player.name}｜tick ${system.currentTick}`);
  const state = activeBots.get(player.id);

  if (!state) {
    lines.push("§c• AI 未召喚：目前沒有任何 AI 實體綁定在你身上。");
    lines.push(`§7• 召喚失敗累計：§c${aiSpawnFailures}§7 次（>0 代表你旁邊空間不足，鐵巨人需要 2×3×2）`);
    lines.push("§e• 解法：走到空曠處說「§fai§e」開選單，按【⚡ 召喚 / 啟動：戰神秒怪護衛 ＋ 自動砍樹挖礦】。");
    return lines;
  }

  const e = state.entity;
  const alive = Boolean(e && e.isValid);
  lines.push(`§f• 模式：§e${state.mode}§f｜採集：${state.autoHarvest ? "§a開啟" : "§c關閉"}§f｜AI 實體：${alive ? "§a正常" : "§c不存在（會自動重生）"}`);
  if (alive) {
    try {
      const l = e.location;
      lines.push(`§7• AI 位置：§f${Math.floor(l.x)}, ${Math.floor(l.y)}, ${Math.floor(l.z)} §7(${e.dimension.id})`);
    } catch (_) {}
  }

  const st = state.harvestStats;
  if (st) {
    lines.push(
      `§f• 上次掃描：§e${st.found}§f 個目標／檢查 §e${st.checked}§f 格（未載入 §e${st.unloaded}）｜` +
      `佇列剩 §e${(state.harvestQueue || []).length}`
    );
    lines.push(
      `§f• 被保護跳過：結界 §e${st.wardSkipped}§f 棵樹｜緊貼建築 §e${st.oreBuildSkipped + st.logBuildSkipped}§f 個｜` +
      `累計已挖 §a${state.totalHarvestedCount || 0}§f 格`
    );
    if (st.found === 0 && st.checked > 0) {
      lines.push("§7  ↳ 掃描範圍（半徑 12、上下 -8..+12）真的沒有礦石或原木，換個地方站即可。");
    }
  } else {
    lines.push("§7• 還沒執行過採集掃描（AI 可能剛召喚，或採集是關閉的）。");
  }

  lines.push(
    `§f• 方塊破壞統計：Script API §a${blockEditStats.api}§f｜指令 §e${blockEditStats.cmd}§f｜` +
    `失敗 §c${blockEditStats.fail}§f｜靜默無效 §c${blockEditStats.silent}§f｜未載入 §e${blockEditStats.unloaded}`
  );
  if (blockEditStats.lastError) lines.push(`§c• 最後錯誤：${blockEditStats.lastError}`);
  lines.push(`§f• 召喚失敗累計：§c${aiSpawnFailures}`);

  try {
    const wards = getActiveWardsDebug() || [];
    if (wards.length > 0) {
      const brief = wards.slice(0, 5).map(w => `(${w.x},${w.z})`).join(" ");
      lines.push(`§f• 蘑菇結界 §e${wards.length}§f 座：${brief}${wards.length > 5 ? " …" : ""}§7（只阻擋樹木/木造，礦石不受影響）`);
    }
  } catch (_) {}

  if (!state.autoHarvest) {
    lines.push("§e• 目前採集是關閉的：打 §fai挖礦§e（再打一次關閉），或按選單的【⚡ 召喚 / 啟動…】按鈕。");
  }
  return lines;
}

// ============================================================================
// 6. 核心排程循環與熱重載自動接管
// ============================================================================

// 伺服器啟動或 /reload 熱重載時，若 主人 在線上，只召喚「護衛 AI」，
// 不再自動啟動夜間託管／採集，避免重啟後 AI 擅自開始挖礦改地形。
system.runTimeout(() => {
  try {
    for (const p of world.getAllPlayers()) {
      if (isAuthorizedAiOwner(p)) {
        const freeRoam = loadFreeRoamPref();
        const s = getOrSpawnAiBot(p, freeRoam ? "FREE" : "GUARD");
        const preferHarvest = loadAutoHarvestPref();
        if (s) {
          s.autoHarvest = preferHarvest;
          if (freeRoam) {
            s.freeAnchor = { x: s.entity.location.x, y: s.entity.location.y, z: s.entity.location.z };
            s.freeTarget = null;
            s.freeNextPickTick = 0;
          }
          updateBotNameTag(s);
        }
        console.warn(
          `[AiCompanionBot] [AUTO] 已召喚${freeRoam ? "自由活動" : "護衛"} AI（採集設定沿用上次：${preferHarvest ? "開" : "關"}）for ${p.name}`
        );
      }
    }
  } catch (e) {
    console.warn("[AiCompanionBot] Auto-summon error: " + e);
  }
}, 20);

system.runInterval(() => {
  if (activeBots.size === 0) return;
  const currentTick = system.currentTick;

  for (const [playerId, state] of activeBots.entries()) {
    const player = world.getAllPlayers().find(p => p.id === playerId);
    if (!player || !player.isValid || !isAuthorizedAiOwner(player)) {
      try {
        if (state.entity && state.entity.isValid) state.entity.remove();
      } catch (_) {}
      activeBots.delete(playerId);
      continue;
    }

    if (!state.entity || !state.entity.isValid) {
      // 舊版重生時會建立全新 state，把「自動挖礦」設定一起洗掉，導致 AI 一死
      // 之後就永遠不再挖礦。這裡先記住玩家設定，重生後還原。
      const prevMode = state.mode;
      const prevAutoHarvest = Boolean(state.autoHarvest);
      const fresh = getOrSpawnAiBot(player, prevMode);
      if (fresh) {
        fresh.autoHarvest = prevAutoHarvest;
        updateBotNameTag(fresh);
      }
      continue;
    }

    // 遠端支援模式：錨點改為被支援的玩家；對方離線則自動召回
    let assistTarget = null;
    if (state.mode === "ASSIST") {
      assistTarget = world.getAllPlayers().find(p => p.id === state.assistTargetId) || null;
      if (!assistTarget || !assistTarget.isValid) {
        stopAssistPlayer(player, "對方已離線");
        continue;
      }
    }
    const anchor = assistTarget || player;

    if (state.entity.dimension.id !== anchor.dimension.id) {
      try {
        state.entity.teleport(anchor.location, { dimension: anchor.dimension });
      } catch (_) {}
    }

    try {
      const hp = state.entity.getComponent("minecraft:health");
      if (hp && hp.currentValue < hp.effectiveMax) {
        hp.resetToMaxValue();
      }
    } catch (_) {}

    if (state.mode === "ASSIST") {
      tickAssistMode(player, state, currentTick, assistTarget);
    } else if (state.mode === "AUTOPILOT") {
      tickAutopilotMode(player, state, currentTick);
    } else if (state.mode === "FLATTEN") {
      tickFlattenMode(player, state);
    } else if (state.mode === "DRAGON_SLAYER") {
      tickDragonSlayerMode(player, state, currentTick);
    } else if (state.mode === "BUILDER") {
      tickBuilderMode(player, state);
    } else if (state.mode === "FREE") {
      tickFreeMode(player, state, currentTick);
    } else {
      tickGuardMode(player, state, currentTick);
    }
  }
}, 4);

// 當 主人 登入世界時，自動在身旁召喚專屬戰神 AI 夥伴
if (world.afterEvents?.playerSpawn) {
  world.afterEvents.playerSpawn.subscribe((ev) => {
    const player = ev.player;
    if (!player || !player.isValid || !isAuthorizedAiOwner(player)) return;
    if (!ev.initialSpawn) return;
    system.runTimeout(() => {
      try {
        if (!player.isValid) return;
        const freeRoam = loadFreeRoamPref();
        const s = getOrSpawnAiBot(player, freeRoam ? "FREE" : "GUARD");
        const preferHarvest = loadAutoHarvestPref();
        if (s) {
          // v3.11：還原主人上次的採集設定（全新玩家預設仍是關閉）
          s.autoHarvest = preferHarvest;
          if (freeRoam) {
            s.freeAnchor = { x: s.entity.location.x, y: s.entity.location.y, z: s.entity.location.z };
            s.freeTarget = null;
            s.freeNextPickTick = 0;
          }
          updateBotNameTag(s);
        }
        player.sendMessage(
          "§a§l==================== 👑 主人 專屬戰神 AI v3.11 ====================§r\n" +
          `§7🛡️ 【採集設定】${preferHarvest ? "§a已自動恢復上次設定：開啟（輸入 §eai挖礦§a 可關閉）" : "§c目前關閉（輸入 §eai挖礦§c 或按選單【⚡ 召喚 / 啟動…】開啟）"}§r\n` +
          "§6🌙 【夜間全自動接管玩家控制權 (0 Token)】：\n" +
          "§f  • 聊天室輸入 §e託管§f（或按 §e/ia:bot§f 第1個按鈕）才會開始跨維度探索、拆結構、挖礦打怪並集中入箱\n" +
          "§f  • 聊天室輸入 §e回基地§f 隨時結束託管並回到基地集中物資箱面前驗收！\n" +
          "§6⛰️ 【整地 v3.6 · 直接用 Script API 逐格削平】：\n" +
          "§f  • §e整地 70§f＝自動以你「眼前 16 格」為中心、半徑 32 格削平對齊 Y=70\n" +
          "§f  • §e整地 70 48§f＝指定半徑 48 格；§e整地§f 不帶數字＝對齊你腳下高度\n" +
          "§f  • §e挖礦測試§f＝立即在面前挖 3×3×3 並回報「真的挖掉幾格」\n" +
          "§f  • §eai狀態§f＝AI 診斷報告（為什麼沒挖礦／沒打怪、結界數量、召喚失敗次數）\n" +
          "§b🤝 【臨時借出 AI 給線上玩家 (0 Token)】：輸入 §e借給 玩家名§7（可加 §e打怪§7／§e補血§7／§e採集§7），預設 10 分鐘後自動收回；輸入 §eai回來§7 可提前收回\n" +
          "§7🪓 想恢復「邊走邊自動挖礦」：輸入 §eai挖礦§7（再輸入一次 §e!bot mine§7 可切換關閉）\n" +
          "§a§l==========================================================================§r"
        );
      } catch (_) {}
    }, 40);
  });
}

if (world.beforeEvents?.playerInteractWithEntity) {
  world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
    const { player, target } = ev;
    if (!player || !target) return;
    try {
      if (target.hasTag && target.hasTag("ai_companion_bot")) {
        ev.cancel = true;
        system.run(() => {
          if (!isAuthorizedAiOwner(player)) {
            rejectUnauthorized(player);
            return;
          }
          openAiBotControlMenu(player);
        });
      }
    } catch (_) {}
  });
}

// 蹲下(潛行) + 手持終界之眼 / 任意劍 / 任意斧頭 右鍵使用時，直接開啟 主人 專屬 AI 控制台
if (world.afterEvents?.itemUse) {
  world.afterEvents.itemUse.subscribe((ev) => {
    const player = ev.source;
    if (!player || !player.isValid || !isAuthorizedAiOwner(player)) return;
    if (!player.isSneaking) return;
    const item = ev.itemStack;
    if (!item) return;
    const tid = item.typeId.toLowerCase();
    if (tid.includes("sword") || tid.includes("_axe") || tid === "minecraft:ender_eye" || tid === "minecraft:nether_star") {
      system.run(() => openAiBotControlMenu(player));
    }
  });
}

// 蹲下(潛行) + 手持任意劍 / 斧頭 揮動時，也可快速喚出 主人 專屬 AI 控制台
if (world.afterEvents?.playerSwingStart) {
  world.afterEvents.playerSwingStart.subscribe((ev) => {
    const player = ev.player;
    if (!player || !player.isValid || !isAuthorizedAiOwner(player)) return;
    if (!player.isSneaking) return;
    try {
      const equippable = player.getComponent("minecraft:equippable");
      const main = equippable?.getEquipment(EquipmentSlot?.Mainhand ?? "Mainhand");
      const tid = (main?.typeId || "").toLowerCase();
      if (tid.includes("sword") || tid.includes("_axe") || tid === "minecraft:ender_eye") {
        system.run(() => openAiBotControlMenu(player));
      }
    } catch (_) {}
  });
}

// ============================================================================
// 6.5. 🧠 Gemini 3.8 Flash 智慧 LLM 大腦系統 (Mindcraft 架構 · 消耗 Token)
// ============================================================================

let globalGeminiTokensUsed = 0;
let globalGeminiCallsCount = 0;
const geminiChunkBuffer = new Map();

function decodeBase64Utf8(b64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = String(b64 || "").replace(/[^A-Za-z0-9+/]/g, "");
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = chars.indexOf(clean[i]);
    const c2 = i + 1 < clean.length ? chars.indexOf(clean[i + 1]) : 0;
    const c3 = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : -1;
    if (c1 < 0 || c2 < 0) break;
    const triplet = (c1 << 18) | (c2 << 12) | ((c3 > 0 ? c3 : 0) << 6) | (c4 > 0 ? c4 : 0);
    bytes.push((triplet >> 16) & 0xff);
    if (c3 >= 0) bytes.push((triplet >> 8) & 0xff);
    if (c4 >= 0) bytes.push(triplet & 0xff);
  }
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0) {
      const b2 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b1 & 0x1f) << 6) | b2);
    } else if ((b1 & 0xf0) === 0xe0) {
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b1 & 0x0f) << 12) | (b2 << 6) | b3);
    } else if ((b1 & 0xf8) === 0xf0) {
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      const b4 = bytes[i++] & 0x3f;
      let cp = ((b1 & 0x07) << 18) | (b2 << 12) | (b3 << 6) | b4;
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

export function startCustomLlmBuild(player, buildTitle, compactBlocks) {
  if (!isAuthorizedAiOwner(player)) return;
  if (!Array.isArray(compactBlocks) || compactBlocks.length === 0) return;

  const dim = player.dimension;
  let viewDir = { x: 0, z: 1 };
  try {
    const vd = player.getViewDirection();
    const len = Math.hypot(vd.x, vd.z);
    if (len > 0.01) {
      viewDir = { x: vd.x / len, z: vd.z / len };
    }
  } catch (_) {}

  const ox = Math.floor(player.location.x + viewDir.x * 6);
  const oy = Math.floor(player.location.y);
  const oz = Math.floor(player.location.z + viewDir.z * 6);

  let minX = ox, maxX = ox, minZ = oz, maxZ = oz;
  const rawBlocks = [];

  for (const item of compactBlocks) {
    let dx = 0, dy = 0, dz = 0, blockId = "stone_bricks";
    if (Array.isArray(item) && item.length >= 4) {
      dx = Number(item[0]) || 0;
      dy = Number(item[1]) || 0;
      dz = Number(item[2]) || 0;
      blockId = String(item[3] || "stone_bricks").replace(/^minecraft:/, "");
    } else if (item && typeof item === "object") {
      dx = Number(item.dx ?? item.x ?? 0) || 0;
      dy = Number(item.dy ?? item.y ?? 0) || 0;
      dz = Number(item.dz ?? item.z ?? 0) || 0;
      blockId = String(item.blockId || item.block || "stone_bricks").replace(/^minecraft:/, "");
    } else {
      continue;
    }
    dx = Math.max(-10, Math.min(10, Math.round(dx)));
    dy = Math.max(-2, Math.min(18, Math.round(dy)));
    dz = Math.max(-10, Math.min(10, Math.round(dz)));
    const bx = ox + dx;
    const by = oy + dy;
    const bz = oz + dz;
    if (bx < minX) minX = bx;
    if (bx > maxX) maxX = bx;
    if (bz < minZ) minZ = bz;
    if (bz > maxZ) maxZ = bz;
    rawBlocks.push({ x: bx, y: by, z: bz, blockId });
  }

  if (rawBlocks.length === 0) return;

  const hitWard = findOverlappingWard(minX - 1, maxX + 1, minZ - 1, maxZ + 1, dim.id);
  if (hitWard) {
    player.sendMessage(
      `§c🛡️ [守護結界] Gemini 建造受阻！目標區域位於 §6(X:${hitWard.x}, Y:${hitWard.y}, Z:${hitWard.z})§c 的 100×100 蘑菇結界內！`
    );
    return;
  }

  const state = getOrSpawnAiBot(player, "BUILDER");
  if (!state) return;

  rawBlocks.sort((a, b) => a.y - b.y);
  state.mode = "BUILDER";
  state.buildBlueprintName = buildTitle || "🎨 Gemini LLM 創意建築";
  state.buildQueue = rawBlocks;
  state.buildTotal = rawBlocks.length;
  state.buildPlaced = 0;
  state.buildRecordBlocks = [];
  updateBotNameTag(state);

  player.sendMessage(
    `§b🧠 [Gemini 3D 建築師] 已將 LLM 設計的【§e${state.buildBlueprintName}§b】轉化為 §a${rawBlocks.length}§b 個實體方塊，正在您正前方 6 格處動工興建（可輸入 §f!bot undo§b 撤銷）！`
  );
}

export function sendGeminiLlmRequest(player, promptText, requestType = "COMMAND") {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }
  // 主人自己呼叫 LLM 時，先讓公頻聊天讓路，避免回覆對錯人
  publicChat.lastOwnerReqAt = Date.now();

  const state = getOrSpawnAiBot(player);
  const dim = player.dimension;
  let hpVal = 20;
  try {
    const hpComp = player.getComponent("minecraft:health");
    if (hpComp) hpVal = Math.round(hpComp.currentValue);
  } catch (_) {}

  let hostileSummary = [];
  try {
    const hostiles = dim.getEntities({ location: player.location, maxDistance: 32 }).filter(e => isHostileMob(e));
    const counts = {};
    for (const h of hostiles) {
      const k = h.typeId.replace("minecraft:", "");
      counts[k] = (counts[k] || 0) + 1;
    }
    hostileSummary = Object.entries(counts).map(([k, v]) => `${k}x${v}`).slice(0, 8);
  } catch (_) {}

  // v3.8 精細感知：視線方塊、背包摘要、16 格內實體（全部本地計算，0 Token）
  let viewInfo = "無";
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: 8, includeLiquidBlocks: true });
    if (hit && hit.block) {
      const bl = hit.block.location;
      const dist = Math.hypot(bl.x - player.location.x, bl.y - player.location.y, bl.z - player.location.z);
      viewInfo = `${hit.block.typeId.replace("minecraft:", "")} @ (${Math.floor(bl.x)}, ${Math.floor(bl.y)}, ${Math.floor(bl.z)}) 距離 ${dist.toFixed(1)}`;
    }
  } catch (_) {}

  let invSummary = "空";
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      const counts = {};
      for (let i = 0; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (!it) continue;
        const k = it.typeId.replace("minecraft:", "");
        counts[k] = (counts[k] || 0) + it.amount;
      }
      const parts = Object.entries(counts).slice(0, 12).map(([k, v]) => `${k}x${v}`);
      invSummary = parts.length ? parts.join(", ") : "空";
    }
  } catch (_) {}

  let nearbyEntities = [];
  try {
    const ents = dim.getEntities({ location: player.location, maxDistance: 16 });
    nearbyEntities = ents.slice(0, 8).map((e) => ({
      id: e.id,
      type: e.typeId.replace("minecraft:", ""),
      dist: Math.round(Math.hypot(
        e.location.x - player.location.x,
        e.location.y - player.location.y,
        e.location.z - player.location.z
      ) * 10) / 10
    }));
  } catch (_) {}

  const reqPayload = {
    reqId: `${Date.now()}`,
    type: requestType,
    player: player.name,
    dim: dim.id.replace("minecraft:", ""),
    x: Math.round(player.location.x),
    y: Math.round(player.location.y),
    z: Math.round(player.location.z),
    hp: hpVal,
    mode: state ? state.mode : "GUARD",
    autoHarvest: state ? Boolean(state.autoHarvest) : false,
    killed: state ? (state.totalKilledCount || 0) : 0,
    harvested: state ? (state.totalHarvestedCount || 0) : 0,
    hostiles: hostileSummary.join(", ") || "無",
    view: viewInfo,
    inv: invSummary,
    entities: nearbyEntities,
    prompt: String(promptText || "回報目前狀況")
  };

  if (requestType !== "AUTO_PATROL") {
    player.sendMessage(
      `§b🧠 [DeepSeek 大腦] 已發送指令給雲端大腦（按需消耗 Token）：§f「${reqPayload.prompt}」`
    );
  }

  console.warn(`[GEMINI_LLM_REQ] ${JSON.stringify(reqPayload)}`);
}

// ============================================================================
// v3.8 精細動作協定：LLM 只回傳「單一步驟」，本地引擎負責執行
//   MINE_BLOCK {target:[x,y,z]}
//   PLACE_BLOCK {target:[x,y,z], block:"stone"}
//   ATTACK_ENTITY {targetId:"..."} 或 {entityType:"zombie"}
//   MOVE_TO {target:[x,y,z]}        （分段移動，看起來像真的在走）
//   LOOK_AT {target:[x,y,z]}
// ============================================================================
function parseVec3(v) {
  try {
    if (Array.isArray(v) && v.length >= 3) {
      return {
        x: Math.floor(Number(v[0])),
        y: Math.floor(Number(v[1])),
        z: Math.floor(Number(v[2]))
      };
    }
    if (v && typeof v === "object" && v.x !== undefined && v.y !== undefined && v.z !== undefined) {
      return {
        x: Math.floor(Number(v.x)),
        y: Math.floor(Number(v.y)),
        z: Math.floor(Number(v.z))
      };
    }
  } catch (_) {}
  return null;
}

const AI_BLOCK_DROP_MAP = {
  "minecraft:stone": "minecraft:cobblestone",
  "minecraft:grass_block": "minecraft:dirt",
  "minecraft:dirt_with_roots": "minecraft:dirt",
  "minecraft:deepslate": "minecraft:cobbled_deepslate",
  "minecraft:coal_ore": "minecraft:coal",
  "minecraft:deepslate_coal_ore": "minecraft:coal",
  "minecraft:iron_ore": "minecraft:raw_iron",
  "minecraft:deepslate_iron_ore": "minecraft:raw_iron",
  "minecraft:copper_ore": "minecraft:raw_copper",
  "minecraft:deepslate_copper_ore": "minecraft:raw_copper",
  "minecraft:gold_ore": "minecraft:raw_gold",
  "minecraft:deepslate_gold_ore": "minecraft:raw_gold",
  "minecraft:diamond_ore": "minecraft:diamond",
  "minecraft:deepslate_diamond_ore": "minecraft:diamond",
  "minecraft:emerald_ore": "minecraft:emerald",
  "minecraft:deepslate_emerald_ore": "minecraft:emerald",
  "minecraft:lapis_ore": "minecraft:lapis_lazuli",
  "minecraft:deepslate_lapis_ore": "minecraft:lapis_lazuli",
  "minecraft:redstone_ore": "minecraft:redstone",
  "minecraft:deepslate_redstone_ore": "minecraft:redstone",
  "minecraft:ancient_debris": "minecraft:netherite_scrap",
  "minecraft:quartz_ore": "minecraft:quartz"
};

// 挖掉 LLM 指定的一格，並把對應掉落物直接給玩家（不是憑空生成材料）
function aiActionMine(owner, pos) {
  const dim = owner.dimension;
  let block = null;
  try {
    block = dim.getBlock(pos);
  } catch (_) {}
  if (!block) {
    owner.sendMessage("§7[AI] 目標區塊尚未載入，無法挖取。");
    return;
  }
  if (block.isAir) {
    owner.sendMessage("§7[AI] 那個位置已經是空氣了。");
    return;
  }
  const typeId = block.typeId;
  if (breakBlockAt(dim, pos.x, pos.y, pos.z) !== 1) {
    owner.sendMessage(`§c[AI] 無法挖除 ${typeId.replace("minecraft:", "")}（可能是保護方塊或區塊未載入）。`);
    return;
  }
  const dropId = AI_BLOCK_DROP_MAP[typeId] || typeId;
  try {
    giveItemSafely(owner, new ItemStack(dropId, 1));
  } catch (_) {}
  try {
    dim.playSound("dig.stone", pos, { volume: 0.8, pitch: 1.1 });
  } catch (_) {}
  safeParticle(dim, "minecraft:villager_happy", { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
  owner.onScreenDisplay?.setActionBar(
    `§a⛏️ 已挖除 §e${typeId.replace("minecraft:", "")}§a @ (${pos.x}, ${pos.y}, ${pos.z}) → §b+1 ${dropId.replace("minecraft:", "")}`
  );
}

// 把指定座標補上一格方塊（會消耗背包內的同一種方塊，沒有就只鋪 1 格並提示）
function aiActionPlace(owner, pos, blockId) {
  const dim = owner.dimension;
  const raw = String(blockId || "").trim();
  if (!raw) {
    owner.sendMessage("§c[AI] 沒有指定要放置的方塊種類。");
    return;
  }
  const id = raw.includes(":") ? raw : `minecraft:${raw}`;
  if (setBlockHard(dim, pos.x, pos.y, pos.z, id)) {
    try {
      dim.playSound("dig.wood", pos, { volume: 0.7, pitch: 1.2 });
    } catch (_) {}
    owner.onScreenDisplay?.setActionBar(
      `§a🧱 已放置 §e${id.replace("minecraft:", "")}§a @ (${pos.x}, ${pos.y}, ${pos.z})`
    );
  } else {
    owner.sendMessage("§c[AI] 放置失敗（位置超出世界或區塊未載入）。");
  }
}

// 攻擊 LLM 指定的實體：用 id 精準鎖定，或按座標／種類找最近的目標
function aiActionAttack(owner, data) {
  const dim = owner.dimension;
  let target = null;

  if (data.targetId) {
    try {
      target = world.getEntity(String(data.targetId));
    } catch (_) {}
  }

  if (!target) {
    const tp = parseVec3(data.target) || parseVec3(data.targetPos);
    if (tp) {
      try {
        const list = dim.getEntities({ location: { x: tp.x + 0.5, y: tp.y + 0.5, z: tp.z + 0.5 }, maxDistance: 3 });
        target = list.find((e) => isHostileMob(e)) || list[0] || null;
      } catch (_) {}
    }
  }

  if (!target && data.entityType) {
    try {
      const wanted = String(data.entityType).includes(":") ? String(data.entityType) : `minecraft:${data.entityType}`;
      const list = dim.getEntities({ location: owner.location, maxDistance: 24, type: wanted });
      target = list[0] || null;
    } catch (_) {}
  }

  if (!target || !target.isValid) {
    owner.sendMessage("§7[AI] 找不到可攻擊的目標（可能已經死亡或離開）。");
    return;
  }

  const name = target.typeId.replace("minecraft:", "");
  const killed = dealTrueDamageToMob(target, 120, owner);
  drawParticleBeam(
    dim,
    { x: owner.location.x, y: owner.location.y + 1.6, z: owner.location.z },
    { x: target.location.x, y: target.location.y + 0.8, z: target.location.z },
    "minecraft:endrod",
    1.2
  );
  try {
    dim.playSound("random.orb", target.location, { volume: 0.8, pitch: 1.4 });
  } catch (_) {}
  owner.onScreenDisplay?.setActionBar(killed ? `§c⚔️ 已擊殺 §e${name}` : `§e⚔️ 已重擊 §c${name}§e（120 真傷）`);
}

// 分段移動：每 2 ticks 走一小步，視覺上像真的在走路（不是瞬間傳送）
function aiWalkTo(owner, pos, maxSteps = 60) {
  let steps = 0;
  const runId = system.runInterval(() => {
    try {
      if (!owner.isValid || steps++ >= maxSteps) {
        system.clearRun(runId);
        return;
      }
      const cur = owner.location;
      const tx = pos.x + 0.5;
      const ty = pos.y;
      const tz = pos.z + 0.5;
      const dx = tx - cur.x;
      const dy = ty - cur.y;
      const dz = tz - cur.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1.0) {
        system.clearRun(runId);
        return;
      }
      const step = Math.min(1.0, dist);
      owner.teleport(
        { x: cur.x + (dx / dist) * step, y: cur.y + (dy / dist) * step, z: cur.z + (dz / dist) * step },
        {
          dimension: owner.dimension,
          facingLocation: { x: tx, y: ty + 1, z: tz }
        }
      );
    } catch (_) {
      system.clearRun(runId);
    }
  }, 2);
}

// 轉頭看向指定座標
function aiLookAt(owner, pos) {
  try {
    owner.teleport(owner.location, {
      dimension: owner.dimension,
      facingLocation: { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 }
    });
  } catch (_) {}
}

function handleGeminiDecodedResponse(jsonStr) {
  try {
    const envelope = JSON.parse(jsonStr);
    let data = envelope;
    if (envelope && typeof envelope.llmJson === "string" && envelope.llmJson.trim()) {
      try {
        data = JSON.parse(envelope.llmJson);
      } catch (_) {
        data = { reply: envelope.llmJson, action: "NONE", blocks: [] };
      }
    }

    const tokens = Number(envelope.tokens ?? data.tokens ?? 0);
    const promptTokens = Number(envelope.promptTokens ?? data.promptTokens ?? 0);
    const thoughtTokens = Number(envelope.thoughtTokens ?? data.thoughtTokens ?? 0);
    const outputTokens = Number(envelope.outputTokens ?? data.outputTokens ?? 0);

    globalGeminiTokensUsed += tokens;
    globalGeminiCallsCount += 1;

    const reply = String(data.reply || "收到指令，立即為您執行！");
    const action = String(data.action || "NONE").toUpperCase();
    const blockCount = Array.isArray(data.blocks) ? data.blocks.length : 0;

    console.warn(`[AiCompanionBot] [GEMINI_EXEC] Action=${action} | Blocks=${blockCount} | Tokens=${tokens} (Total=${globalGeminiTokensUsed}) | Reply=${reply}`);

    // 公頻聊天回覆優先處理：不需要主人上線，也只貼一句話、不執行任何動作
    if (publicChat.pending && Date.now() - publicChat.pending.at < 90000) {
      const pc = publicChat.pending;
      publicChat.pending = null;
      const hist = publicChat.history.get(pc.name) || [];
      hist.push({ q: pc.text, a: reply });
      while (hist.length > 4) hist.shift();
      publicChat.history.set(pc.name, hist);
      const line = String(reply)
        .replace(/[\r\n]+/g, " ")
        
        .slice(0, 160);
      const viaFake = fakePlayerSay("@" + pc.name + " " + line);
      if (!viaFake) world.sendMessage("§e🗣 §b[AI夥伴] §f" + line);
      console.warn("[AiBot] [PUBLIC_CHAT] " + pc.name + " -> " + line + " (tokens=" + tokens + ", via=" + (viaFake ? "fake_player" : "system") + ")");
      return;
    }

    const owner = world.getAllPlayers().find(p => isAuthorizedAiOwner(p));
    if (!owner || !owner.isValid) return;

    const state = getOrSpawnAiBot(owner);
    if (state) {
      state.llmTokensUsed = globalGeminiTokensUsed;
      state.llmCallsCount = globalGeminiCallsCount;
      updateBotNameTag(state);
    }

    owner.sendMessage(
      `§b§l==================== 🧠 DeepSeek 智慧大腦 (按需觸發) ====================§r\n` +
      `§e🤖 專屬戰神 AI：§f${reply}\n` +
      `§7⚡ 執行動作：§a${action}${blockCount > 0 ? ` (${blockCount} 格方塊)` : ""}§7 ｜ 本次消耗：§e${tokens} Tokens §7(輸入:${promptTokens} / 輸出:${outputTokens})\n` +
      `§7📊 本次連線累計消耗：§b${globalGeminiTokensUsed} Tokens §7(共手動呼叫 ${globalGeminiCallsCount} 次)\n` +
      `§b§l========================================================================§r`
    );

    try {
      owner.playSound("random.orb", { volume: 0.9, pitch: 1.3 });
    } catch (_) {}

    if (action === "CUSTOM_BUILD" && Array.isArray(data.blocks) && data.blocks.length > 0) {
      startCustomLlmBuild(owner, data.buildTitle || "🎨 Gemini LLM 創意建築", data.blocks);
    } else if (action === "BUILD_BLUEPRINT" && data.blueprintId) {
      startAiBlueprintBuild(owner, String(data.blueprintId));
    } else if (action === "AUTOPILOT" || action === "OVERNIGHT_AUTOPILOT") {
      startOvernightAutopilot(owner, "ALL_IN_ONE");
    } else if (action === "STOP_AUTOPILOT" || action === "RETURN_VAULT") {
      stopOvernightAutopilot(owner, true);
    } else if (action === "FLATTEN_TERRAIN") {
      startTerrainFlatten(owner, data.targetY ?? null, data.radius ?? 24);
    } else if (action === "DRAGON_SLAYER") {
      getOrSpawnAiBot(owner, "DRAGON_SLAYER");
    } else if (action === "EXPEDITION_END") {
      startEndDragonExpedition(owner);
    } else if (action === "GUARD") {
      getOrSpawnAiBot(owner, "GUARD");
    } else if (action === "HARVEST_ON" && state) {
      state.autoHarvest = true;
      updateBotNameTag(state);
    } else if (action === "HARVEST_OFF" && state) {
      state.autoHarvest = false;
      updateBotNameTag(state);
    } else if (action === "MINE_BLOCK" || action === "MINE") {
      const tp = parseVec3(data.target) || parseVec3(data.pos);
      if (tp) aiActionMine(owner, tp);
      else owner.sendMessage("§c[AI] MINE_BLOCK 缺少有效的 target 座標 [x,y,z]。");
    } else if (action === "PLACE_BLOCK" || action === "PLACE") {
      const tp = parseVec3(data.target) || parseVec3(data.pos);
      if (tp) aiActionPlace(owner, tp, data.block || data.blockId);
      else owner.sendMessage("§c[AI] PLACE_BLOCK 缺少有效的 target 座標 [x,y,z]。");
    } else if (action === "ATTACK_ENTITY" || action === "ATTACK") {
      aiActionAttack(owner, data);
    } else if (action === "MOVE_TO" || action === "MOVE") {
      const tp = parseVec3(data.target) || parseVec3(data.pos);
      if (tp) {
        owner.sendMessage(`§a🚶 [AI] 正在前往 (${tp.x}, ${tp.y}, ${tp.z})…`);
        aiWalkTo(owner, tp);
      } else {
        owner.sendMessage("§c[AI] MOVE_TO 缺少有效的 target 座標 [x,y,z]。");
      }
    } else if (action === "LOOK_AT" || action === "LOOK") {
      const tp = parseVec3(data.target) || parseVec3(data.pos);
      if (tp) aiLookAt(owner, tp);
    } else if (action === "UNDO_BUILD") {
      undoLastAiBuild(owner);
    } else if (action === "HEAL_AND_BUFF") {
      try {
        owner.addEffect("instant_health", 20, { amplifier: 255, showParticles: false });
        owner.addEffect("saturation", 200, { amplifier: 255, showParticles: false });
        owner.addEffect("resistance", 1200, { amplifier: 2, showParticles: true });
        owner.addEffect("regeneration", 1200, { amplifier: 2, showParticles: true });
        owner.addEffect("speed", 1200, { amplifier: 1, showParticles: false });
        owner.addEffect("night_vision", 2400, { amplifier: 0, showParticles: false });
      } catch (_) {}
    }
  } catch (err) {
    console.warn("[AiCompanionBot] handleGeminiDecodedResponse error: " + err);
  }
}

if (system.afterEvents?.scriptEventReceive) {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    const id = (ev.id || "").toLowerCase();
    const msg = (ev.message || "").trim();

    if (id === "ia:autopilot") {
      const owner = world.getAllPlayers().find(p => isAuthorizedAiOwner(p));
      if (!owner || !owner.isValid) {
        console.warn("[AiCompanionBot] [Autopilot] 主人 is not currently online.");
        return;
      }
      const cmd = msg.toLowerCase() || "start";
      system.run(() => {
        if (cmd === "stop" || cmd === "home") {
          stopOvernightAutopilot(owner, true);
          console.warn("[AiCompanionBot] [Autopilot] Stopped and returned to Home Vault.");
        } else if (cmd === "nether") {
          startOvernightAutopilot(owner, "NETHER_ONLY");
          console.warn("[AiCompanionBot] [Autopilot] Started in NETHER_ONLY mode.");
        } else if (cmd === "vault") {
          teleportToHomeVault(owner);
        } else {
          startOvernightAutopilot(owner, "ALL_IN_ONE");
          console.warn("[AiCompanionBot] [Autopilot] Started in ALL_IN_ONE overnight mode for " + owner.name);
        }
      });
      return;
    }

    // 🌿 遠端切換 AI 模式（可從伺服器主控台執行）
    //    scriptevent ia:bot free   → 自由活動
    //    scriptevent ia:bot guard  → 貼身護衛
    if (id === "ia:bot") {
      const owner = world.getAllPlayers().find(p => isAuthorizedAiOwner(p));
      if (!owner || !owner.isValid) {
        console.warn("[AiCompanionBot] [BotMode] 主人 is not currently online.");
        return;
      }
      const cmd = msg.toLowerCase() || "guard";
      system.run(() => {
        // 2026-11-19 主人不在電腦前：scriptevent ia:bot off → 跟主人打「ai收回」一樣
        if (cmd === "off" || cmd === "dismiss" || cmd === "收回") {
          despawnAiBot(owner);
          console.warn("[AiCompanionBot] [BotMode] dismissed from console (" + owner.name + ")");
          return;
        }
        if (cmd === "free" || cmd === "自由" || cmd === "散步") {
          const s = getOrSpawnAiBot(owner, "FREE");
          if (!s || !s.entity || !s.entity.isValid) {
            console.warn("[AiCompanionBot] [BotMode] spawn failed");
            owner.sendMessage("§c⚠️ [專屬戰神AI] 召喚失敗：附近需要 2×3×2 空間。");
            return;
          }
          s.assistTargetId = null;
          s.freeAnchor = { x: s.entity.location.x, y: s.entity.location.y, z: s.entity.location.z };
          s.freeTarget = null;
          s.freeNextPickTick = 0;
          saveFreeRoamPref(true);
          updateBotNameTag(s);
          owner.sendMessage("§a🌿 [專屬戰神AI] 已切換【自由活動】：會在附近自己亂走，不會再跟著你。§7輸入 §eai跟隨§7 可叫回來。");
          console.warn("[AiCompanionBot] [BotMode] mode -> FREE (" + owner.name + ")");
        } else {
          const s = getOrSpawnAiBot(owner, "GUARD");
          if (!s || !s.entity || !s.entity.isValid) {
            console.warn("[AiCompanionBot] [BotMode] spawn failed");
            owner.sendMessage("§c⚠️ [專屬戰神AI] 召喚失敗：附近需要 2×3×2 空間。");
            return;
          }
          s.freeAnchor = null;
          s.freeTarget = null;
          saveFreeRoamPref(false);
          updateBotNameTag(s);
          owner.sendMessage("§c⚡ [專屬戰神AI] 已切換回【貼身護衛】。");
          console.warn("[AiCompanionBot] [BotMode] mode -> GUARD (" + owner.name + ")");
        }
      });
      return;
    }

    // 🩺 診斷用 scriptevent：可從伺服器主控台執行
    //    scriptevent ia:diag
    //    即使主人不在線上也會把結果寫進伺服器日誌（方便遠端排查）
    if (id === "ia:diag" || id === "ia:status") {
      const owner = world.getAllPlayers().find(p => isAuthorizedAiOwner(p)) || null;
      const report = owner
        ? buildAiDiagnostics(owner)
        : ["§e[AI 診斷] 主人 目前不在線上，無法取得 AI 狀態。"];
      try {
        console.warn("[AiCompanionBot][DIAG] " + report.map(s => s.replace(/§./g, "")).join(" | "));
      } catch (_) {}
      if (owner) {
        for (const line of report) owner.sendMessage(line);
      }
      return;
    }

    if (!msg) return;

    // scriptevent ia:botsay <文字>：讓 AI 假人在公頻說一句話（測試 / 其他功能共用）
    //   中文從主控台輸入會亂碼，可改送 b64:<UTF-8 base64>
    if (id === "ia:botsay") {
      const text = msg.startsWith("b64:") ? (decodeBase64Utf8(msg.slice(4)) || "") : msg;
      if (!text) return;
      system.run(() => {
        const ok = fakePlayerSay(text);
        console.warn("[AiBot] [BOTSAY] " + (ok ? "sent" : "fake player offline") + ": " + text);
      });
      return;
    }

    if (id === "ia:gemini_res") {
      const decoded = decodeBase64Utf8(msg);
      if (decoded) {
        system.run(() => handleGeminiDecodedResponse(decoded));
      }
    } else if (id === "ia:gemini_chunk") {
      // 格式: <reqId> <idx>/<total> <b64Part>
      const parts = msg.split(/\s+/);
      if (parts.length < 3) return;
      const reqId = parts[0];
      const [idxStr, totalStr] = parts[1].split("/");
      const idx = parseInt(idxStr, 10);
      const total = parseInt(totalStr, 10);
      const b64Part = parts.slice(2).join("");
      if (!reqId || isNaN(idx) || isNaN(total)) return;

      let entry = geminiChunkBuffer.get(reqId);
      if (!entry) {
        entry = { total, chunks: new Array(total).fill("") };
        geminiChunkBuffer.set(reqId, entry);
      }
      entry.chunks[idx] = b64Part;
      if (entry.chunks.every(c => c.length > 0)) {
        const fullB64 = entry.chunks.join("");
        geminiChunkBuffer.delete(reqId);
        const decoded = decodeBase64Utf8(fullB64);
        if (decoded) {
          system.run(() => handleGeminiDecodedResponse(decoded));
        }
      }
    } else if (id === "ia:test_gemini") {
      const testPayload = {
        reqId: `test_${Date.now()}`,
        type: "SELF_TEST",
        player: globalThis.__WJ.owner,
        dim: "overworld",
        x: 0,
        y: 70,
        z: 0,
        hp: 20,
        mode: "GUARD",
        autoHarvest: true,
        killed: 10,
        harvested: 50,
        hostiles: "none",
        prompt: msg
      };
      console.warn(`[GEMINI_LLM_REQ] ${JSON.stringify(testPayload)}`);
    } else if (id === "ia:scan_poly") {
      startPolygonTerrainScan();
    } else if (id === "ia:restore_poly" || id === "ia:restore_terrain") {
      startPolygonTerrainRestore(null);
    }
  });
}

// ============================================================================
// 🏔️ 多邊形山脈地形精準還原引擎 (Polygon Mountain Restoration Engine)
// 支援座標範圍: 11 個多邊形頂點至 Y=161
// 特色:
// 1. 100% 免疫保護: 所有儲存箱、木桶、界伏盒、鐵砧、床、機器絕對不動
// 2. 玩家背包完全獨立，0 影響
// 3. 逐 Tick 預算排程 (BLOCKS_PER_TICK = 500)，杜絕 Watchdog 逾時當機
// 4. 自然地質分層還原:
//    - Y < 64: 水道/河床保持 water，地面 orange_terracotta / stone
//    - 64 <= Y <= 156: 惡地天然陶土色帶 (Orange/Yellow/White/Brown Terracotta) 與原版礦脈 (鐵礦/煤礦/銅礦/金礦)
//    - 157 <= Y <= 159: Dirt / Coarse Dirt
//    - Y == 160: Grass Block (頂層植被草方塊)
//    - Y >= 161: 完整保留空氣與玩家頂部設施 (224 個箱子/床/鐵砧)
// ============================================================================

const RESTORE_POLYGON = [
  { x: 200073, y: 63, z: 199972 },
  { x: 199999, y: 64, z: 199970 },
  { x: 199998, y: 64, z: 199971 },
  { x: 199983, y: 63, z: 199972 },
  { x: 199982, y: 62, z: 199973 },
  { x: 199977, y: 59, z: 199974 },
  { x: 199977, y: 57, z: 200038 },
  { x: 199982, y: 59, z: 200039 },
  { x: 199989, y: 61, z: 200039 },
  { x: 200001, y: 61, z: 200039 },
  { x: 200047, y: 64, z: 200040 }
];

function isInsideRestorePolygon(px, pz) {
  const poly = RESTORE_POLYGON;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z;
    const xj = poly[j].x, zj = poly[j].z;
    if ((zi > pz) !== (zj > pz) && px <= (xj - xi) * (pz - zi) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// 根據 Y 海拔高度與空間雜湊，計算惡地山脈原生方塊
function getNaturalMountainBlock(x, y, z) {
  if (y >= 160) return "minecraft:grass_block";
  if (y >= 157) return "minecraft:dirt";

  // Y < 64 的河床/水岸區
  if (y < 64 && (z >= 200038 || (x <= 199983 && z >= 199973))) {
    return "minecraft:water";
  }

  // 礦脈隨機生成器 (確定性空間偽隨機)
  const h = Math.abs((x * 374761393 ^ y * 668265263 ^ z * 314159265)) % 1000;
  if (h < 25) return "minecraft:coal_ore";
  if (h < 40) return "minecraft:iron_ore";
  if (h < 50) return "minecraft:copper_ore";
  if (h < 62) return "minecraft:gold_ore"; // 惡地特產大量金礦

  // 惡地經典天然陶土色帶 (Mesa Terracotta Stratification)
  const band = y % 18;
  if (band === 0 || band === 1) return "minecraft:orange_terracotta";
  if (band === 2) return "minecraft:yellow_terracotta";
  if (band === 3 || band === 4) return "minecraft:terracotta";
  if (band === 5) return "minecraft:white_terracotta";
  if (band === 6 || band === 7) return "minecraft:brown_terracotta";
  if (band === 8) return "minecraft:terracotta";
  if (band === 9 || band === 10) return "minecraft:light_gray_terracotta";
  if (band === 11 || band === 12) return "minecraft:orange_terracotta";
  if (band === 13) return "minecraft:red_terracotta";
  if (band === 14) return "minecraft:yellow_terracotta";
  if (band === 15) return "minecraft:white_terracotta";
  return "minecraft:stone";
}

let activeRestoreJob = null;

export function startPolygonTerrainScan() {
  const dim = world.getDimension("overworld");
  let minX = 200073, maxX = 199977, minZ = 200040, maxZ = 199970;
  for (const p of RESTORE_POLYGON) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  let totalCols = 0;
  let containers = [];
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      if (!isInsideRestorePolygon(x + 0.5, z + 0.5)) continue;
      totalCols++;
      for (let y = 161; y <= 164; y++) {
        let b = null;
        try { b = dim.getBlock({ x, y, z }); } catch (_) {}
        if (b && isProtectedFromFlatten(b.typeId)) {
          containers.push({ x, y, z, typeId: b.typeId });
        }
      }
    }
  }
  console.warn(`[POLY_SCAN_FAST] TotalColumns=${totalCols} | TopContainersSample=${containers.length}`);
}

export function startPolygonTerrainRestore(initiatorPlayer = null) {
  if (activeRestoreJob) {
    const msg = `§e⛰️ [地形還原] 地形還原任務正在進行中 (${activeRestoreJob.percent}%)，請稍候...`;
    if (initiatorPlayer && initiatorPlayer.isValid) initiatorPlayer.sendMessage(msg);
    console.warn(`[POLY_RESTORE] Task already running (${activeRestoreJob.percent}%)`);
    return;
  }

  const dim = world.getDimension("overworld");
  let minX = 200073, maxX = 199977, minZ = 200040, maxZ = 199970;
  for (const p of RESTORE_POLYGON) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  // 建立柱子隊列
  const columns = [];
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      if (isInsideRestorePolygon(x + 0.5, z + 0.5)) {
        columns.push({ x, z });
      }
    }
  }

  const totalColumns = columns.length;
  let currentColIdx = 0;
  let currentY = 57;
  let restoredBlocks = 0;
  let protectedBlocks = 0;
  let skippedSolid = 0;
  const startTick = system.currentTick;
  const BLOCKS_PER_TICK = 500;

  console.warn(`[POLY_RESTORE] Starting mountain terrain restoration over ${totalColumns} columns...`);
  if (initiatorPlayer && initiatorPlayer.isValid) {
    initiatorPlayer.sendMessage(`§a⛰️ [地形還原引擎] 啟動！正在還原 ${totalColumns} 柱山脈多邊形範圍 (高度 57..161)...`);
  }

  activeRestoreJob = {
    percent: 0,
    restored: 0,
    protected: 0,
    intervalId: null
  };

  const intervalId = system.runInterval(() => {
    let budget = BLOCKS_PER_TICK;

    while (budget > 0 && currentColIdx < totalColumns) {
      const col = columns[currentColIdx];
      const x = col.x;
      const z = col.z;
      const y = currentY;

      budget--;
      currentY++;

      // 檢查目前方塊
      let b = null;
      try {
        b = dim.getBlock({ x, y, z });
      } catch (_) {}

      if (b) {
        // 1. 嚴格免疫保護：檢查貴重方塊清單與背包組件
        const isProt = isProtectedFromFlatten(b.typeId);
        let hasInv = false;
        try {
          if (b.getComponent("inventory")) hasInv = true;
        } catch (_) {}

        if (isProt || hasInv) {
          protectedBlocks++;
        } else if (b.isAir) {
          // 2. 僅針對被挖空的空氣格填回原生山體
          const targetType = getNaturalMountainBlock(x, y, z);
          try {
            dim.setBlockType({ x, y, z }, targetType);
            restoredBlocks++;
          } catch (_) {}
        } else {
          // 3. 原生固體或既有建築保留
          skippedSolid++;
        }
      }

      if (currentY > 160) {
        currentY = 57;
        currentColIdx++;
      }
    }

    const pct = Math.min(100, Math.floor((currentColIdx / totalColumns) * 100));
    activeRestoreJob.percent = pct;
    activeRestoreJob.restored = restoredBlocks;
    activeRestoreJob.protected = protectedBlocks;

    // 每秒 (20 ticks) 更新進度提示
    if ((system.currentTick - startTick) % 20 === 0 || currentColIdx >= totalColumns) {
      const statusMsg = `§e⛰️ [山脈還原] 進度: §a${pct}%§e (${currentColIdx}/${totalColumns} 柱) | 已修復: §b${restoredBlocks.toLocaleString()}§e 格 | 🛡️ 保護箱子/床: §a${protectedBlocks}§e 格`;
      try {
        for (const p of world.getAllPlayers()) {
          p.onScreenDisplay?.setActionBar(statusMsg);
        }
      } catch (_) {}
    }

    // 完成結案
    if (currentColIdx >= totalColumns) {
      system.clearRun(intervalId);
      activeRestoreJob = null;
      const durationSec = ((system.currentTick - startTick) / 20).toFixed(1);
      const finishMsg = `§a⛰️ [地形還原完成] 成功還原多邊形山體！共填回 §e${restoredBlocks.toLocaleString()}§a 個天然方塊，耗時 ${durationSec} 秒。完整保護 §e${protectedBlocks}§a 個貴重箱子／床／設施，玩家背包與箱子物資 100% 完好無損！`;
      try {
        world.sendMessage(finishMsg);
      } catch (_) {}
      console.warn(`[POLY_RESTORE_COMPLETE] Restored=${restoredBlocks} | Protected=${protectedBlocks} | Skipped=${skippedSolid} | Time=${durationSec}s`);
    }
  }, 1);

  activeRestoreJob.intervalId = intervalId;
}

export function openGeminiLlmPromptMenu(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  getOrSpawnAiBot(player);
  const presetTasks = [
    "💬 【自訂指令】使用下方文字框輸入任何要求或創意建築",
    "🌸 【Gemini 創意蓋房】幫我在正前方設計並建造一座日式櫻花涼亭與燈籠",
    "💎 【Gemini 創意蓋房】幫我設計並建造一座鑽石與黃金打造的國王王座",
    "⛲ 【Gemini 創意蓋房】幫我設計並建造一座發光海晶石噴泉花園",
    "🏰 【Gemini 創意蓋房】幫我設計並建造一座黑曜石附魔祭壇高塔",
    "💖 【Gemini 創意蓋房】幫我設計並建造一座粉紅羊毛立體愛心雕像",
    "🔍 【Gemini 戰術分析】掃描我周圍 32 格戰況，幫我補滿血並施放全套戰神 Buff",
    "🐉 【Gemini 屠龍指揮】分析屠龍戰術並立即帶我遠征終界打贏終界龍"
  ];

  const modal = new ModalFormData()
    .title("§b§l🧠 Gemini 3.8 Flash 智慧指揮台 (手動消耗 Token)")
    .dropdown(
      `§e📊 累計已消耗：§b${globalGeminiTokensUsed} Tokens §7(呼叫 ${globalGeminiCallsCount} 次｜僅手動觸發時消耗)\n§f請選擇快捷 LLM 任務（或選第一項自由打字）：`,
      presetTasks,
      { defaultValue: 0 }
    )
    .textField(
      "§f💬 輸入給 Gemini AI 的自然語言指令 / 想蓋的任何創意建築：",
      "例如：幫我蓋一座 5x5 的玻璃溫室、或陪我聊天分析戰況",
      { defaultValue: "" }
    );

  modal.show(player).then((res) => {
    if (res.canceled || !res.formValues) return;
    const [presetIdx, customText] = res.formValues;

    let finalPrompt = String(customText || "").trim();
    if (!finalPrompt) {
      if (presetIdx === 1) finalPrompt = "請幫我在正前方設計並現場建造一座精緻的日式櫻花木涼亭（使用 cherry_planks, cherry_log, cherry_fence, lantern 等方塊）！";
      else if (presetIdx === 2) finalPrompt = "請幫我在正前方設計並現場建造一座氣派的鑽石與黃金國王王座（使用 gold_block, diamond_block, red_wool, quartz_stairs, sea_lantern 等方塊）！";
      else if (presetIdx === 3) finalPrompt = "請幫我在正前方設計並現場建造一座發光海晶石許願噴泉池（使用 prismarine_bricks, sea_lantern, water, iron_bars 等方塊）！";
      else if (presetIdx === 4) finalPrompt = "請幫我在正前方設計並現場建造一座黑曜石附魔祭壇高塔（使用 obsidian, enchanting_table, bookshelf, end_rod, crying_obsidian 等方塊）！";
      else if (presetIdx === 5) finalPrompt = "請幫我在正前方設計並現場建造一座立體粉紅色愛心紀念碑（使用 pink_wool, magenta_wool, red_wool, sea_lantern 等方塊）！";
      else if (presetIdx === 6) finalPrompt = "請分析我目前的座標與周圍威脅，立即幫我補滿血量與施放全套強化 Buff (action: HEAL_AND_BUFF)！";
      else if (presetIdx === 7) finalPrompt = "請制定終界屠龍戰術並立即帶領我傳送至終界中央島討伐終界龍 (action: EXPEDITION_END)！";
      else finalPrompt = "你好！請向主人 主人 問好，回報我目前的座標與安全狀況，並為我施放戰神強化 Buff (action: HEAL_AND_BUFF)！";
    }

    sendGeminiLlmRequest(player, finalPrompt, "UI_MODAL");
  }).catch((err) => {
    console.warn("[AiBot] openGeminiLlmPromptMenu error: " + err);
  });
}

// ============================================================================
// 7. 帶領主人一鍵遠征終界中央島並啟動屠龍模式
// ============================================================================

export function startEndDragonExpedition(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const endDim = world.getDimension("the_end");
  if (!endDim) {
    player.sendMessage("§c無法取得終界維度！");
    return;
  }

  const state = getOrSpawnAiBot(player, "DRAGON_SLAYER");

  if (player.dimension.id !== "minecraft:the_end") {
    const landing = { x: 10.5, y: 66.0, z: 0.5 };
    player.teleport(landing, { dimension: endDim });
    system.runTimeout(() => {
      try {
        runCmd(endDim, "fill 8 65 -2 12 65 2 obsidian");
        runCmd(endDim, "fill 8 66 -2 12 69 2 air");
        if (state && state.entity && state.entity.isValid) {
          state.entity.teleport({ x: 11.5, y: 66.0, z: 0.5 }, { dimension: endDim });
        }
      } catch (_) {}
    }, 5);
  }

  player.sendMessage(
    `§d§l==================== 🐉 戰神 AI 全自動屠龍模式啟動 ====================§r\n` +
    `§a✓ 已為 主人 啟動最高火力屠龍程序：\n` +
    `§e  1. 【極速爆水晶】每 0.4 秒自動破除鐵欄杆並瞬爆一座黑曜石柱終界水晶！\n` +
    `§b  2. 【絕對防禦】自動抹除龍息火球與毒雲，並賦予您抗性 II 與生命回復 II 護盾！\n` +
    `§c  3. 【雷霆秒龍】每秒 225+ 破甲真傷轟擊終界龍，幾秒內即可完成討伐！\n` +
    `§d§l========================================================================§r`
  );
}

// ============================================================================
// 8. 圖形化控制選單 (僅 主人 可開啟) 與快捷聊天指令
// ============================================================================

export function openAiBotControlMenu(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const state = activeBots.get(player.id);
  const isSummoned = Boolean(state && state.entity && state.entity.isValid);
  const currentMode = isSummoned ? state.mode : "未召喚";
  const harvestStatus = (state && state.autoHarvest) ? "§a開啟中 (需手動開啟)" : "§7關閉 (安全預設)";
  const vcfg = loadHomeVaultConfig();
  const vaultCoordStr = vcfg ? `(${vcfg.originX}, ${vcfg.originY}, ${vcfg.originZ})` : "尚未綁定 (啟動託管時自動建立)";
  const vaultCount = vcfg ? (vcfg.totalItemsStored || 0) : 0;

  const form = new ActionFormData();
  form.title("§6§l👑 主人 專屬戰神 AI 控制台§r");

  let body = `§f【專屬主人】§e${player.name}§r (帳號綁定保護中)\n`;
  body += `§f【AI 狀態】${isSummoned ? `§a運行中 (${currentMode})` : "§7待命未召喚"}\n`;
  body += `§f【📦 基地物資總倉】§e${vaultCoordStr} §7(累計已入箱: §a${vaultCount.toLocaleString()} 件物資§7)\n`;
  body += `§f【自動連根砍樹＋挖礦熔煉】${harvestStatus}\n`;
  body += `§f【🧠 Gemini 3.8 Flash】§b僅手動觸發時消耗 Token §7(累計已用 ${globalGeminiTokensUsed} Tokens / ${globalGeminiCallsCount} 次)\n`;
  if (state) {
    body += `§f【戰績統計】已秒殺怪物：§c${state.totalKilledCount || 0} 隻§f ｜ 已採集木礦：§a${state.totalHarvestedCount || 0} 格§r\n`;
  }
  body += `§7──────────────────────────\n`;
  body += `§6🌙 【夜間全自動玩家控制權接管】：整晚自動帶領角色跨維度探索、拆解地獄堡壘與黑石遺蹟、挖遠古遺骸與鑽石、打怪並將所有建材集中存入基地大箱子！\n`;
  form.body(body);

  form.button(
    "§6【 🌙 啟動：夜間全自動接管玩家控制權 (拆地獄結構＋主世界挖礦入箱) 】\n§7整晚自動巡航地獄與主世界，拆結構當建材、挖礦打怪並集中存入基地箱子",
    "textures/items/recovery_compass_item"
  );
  form.button(
    "§d【 🔥 啟動：專拆地獄結構＋遠古遺骸託管模式 (0 Token) 】\n§7專注在地獄拆解地獄磚/黑石磚/玄武岩/石英/菌光體與Y=15遠古遺骸入箱",
    "textures/blocks/nether_brick"
  );
  form.button(
    "§a【 📦 停止託管 ／ 立即傳送回基地集中物資箱旁 】\n§7結束夜間接管並帶您回到主世界基地大箱子面前驗收整晚物資",
    "textures/blocks/chest_front"
  );
  form.button(
    "§e【 ⛰️ 啟動：愚公移山整地工程 v3.6 (削平前方山脈對齊當前高度) 】\n§7以眼前 16 格為中心、半徑 32 格，逐格削山＋坑洞補平並對齊你腳下高度，挖下石材全部入箱（箱子/機器自動保留）",
    "textures/items/netherite_pickaxe"
  );
  form.button(
    "§a【 🏔️ 啟動：多邊形山脈地形精準還原 (57..161) 】\n§7精準修復被挖空的多邊形山體，完整保護所有箱子／床／物資 (0 影響背包與儲存箱)",
    "textures/blocks/dirt"
  );
  form.button(
    "§b【 🧠 Gemini LLM 智慧指揮台 / 創意自由蓋房 (手動消耗 Token) 】\n§7只有按此發送指令時才消耗 Token！支援自由設計 3D 建築與對話",
    "textures/items/nether_star"
  );
  form.button(
    "§c【 ⚡ 召喚 / 啟動：戰神秒怪護衛 ＋ 自動砍樹挖礦 (0 Token) 】\n§732格雷霆清怪 + 10格連根砍樹與礦脈連採直接入包",
    "textures/items/netherite_sword"
  );
  form.button(
    "§5【 🚀 遠征終界：傳送終界並啟動全自動屠龍 (0 Token) 】\n§7直接帶領您與 AI 傳送至終界中央島展開屠龍決戰",
    "textures/blocks/end_portal"
  );
  form.button(
    "§e【 🏗️ 啟動：AI 預設藍圖逐塊自動蓋房子 (0 Token) 】\n§7選擇生存木屋 / 石磚箭塔 / 終界防空掩體 / 溫室農田",
    "textures/items/iron_pickaxe"
  );
  form.button(
    "§b【 🤝 臨時借出 AI 給線上玩家 (0 Token) 】\n§7選擇玩家與任務（護衛打怪／補血／採集），預設 10 分鐘後自動收回",
    "textures/ui/World"
  );
  form.button(
    "§6【 📍 在我目前位置重設「基地集中物資箱」座標 】\n§7將夜間託管的集中儲物箱改設在您現在站立的位置旁",
    "textures/blocks/sea_lantern"
  );
  form.button(
    "§a【 🌿 自由活動：讓 AI 自己去附近散步（不再跟著你） 】\n§7以你目前位置為中心隨機亂走，不跟隨、不採集、不追怪",
    "textures/items/wheat"
  );
  form.button(
    "§8【 🛑 收回 / 解除召喚 AI 夥伴 】\n§7讓 AI 機器人返回待命狀態",
    "textures/ui/cancel"
  );

  form.show(player).then((res) => {
    if (res.canceled) return;
    switch (res.selection) {
      case 0: {
        startOvernightAutopilot(player, "ALL_IN_ONE");
        break;
      }
      case 1: {
        startOvernightAutopilot(player, "NETHER_ONLY");
        break;
      }
      case 2: {
        stopOvernightAutopilot(player, true);
        break;
      }
      case 3: {
        startTerrainFlatten(player, null, 32);
        break;
      }
      case 4: {
        startPolygonTerrainRestore(player);
        break;
      }
      case 5: {
        system.runTimeout(() => openGeminiLlmPromptMenu(player), 2);
        break;
      }
      case 6: {
        const s = getOrSpawnAiBot(player, "GUARD");
        if (s) {
          s.autoHarvest = true;
          saveAutoHarvestPref(true);
          saveFreeRoamPref(false);
          updateBotNameTag(s);
          player.sendMessage("§a⚡ [專屬戰神AI] 已啟動【32格雷霆秒怪護衛 ＋ 自動挖礦砍樹】(0 Token 消耗)！\n§7在附近站一下，AI 會把半徑 12 格內的礦石與原木挖進你的背包。");
        } else {
          player.sendMessage(
            "§c⚠️ [專屬戰神AI] 召喚失敗：你附近沒有足夠空間生成 AI（鐵巨人需要 2×3×2 空間）。\n" +
            "§7請先走到空曠處或把頭頂方塊挖開，再點一次「召喚 / 啟動」。\n" +
            "§7（可用 §eai狀態§7 指令查看召喚失敗次數與診斷資訊）"
          );
        }
        break;
      }
      case 7: {
        startEndDragonExpedition(player);
        break;
      }
      case 8: {
        system.runTimeout(() => openAiBlueprintSelectMenu(player), 2);
        break;
      }
      case 9: {
        system.runTimeout(() => openAssistDispatchMenu(player), 2);
        break;
      }
      case 10: {
        initHomeVault(player, true);
        break;
      }
      case 11: {
        // 🌿 自由活動：讓 AI 在原地附近自己散步
        const freeState = getOrSpawnAiBot(player, "FREE");
        if (!freeState || !freeState.entity || !freeState.entity.isValid) {
          player.sendMessage("§c⚠️ [專屬戰神AI] 召喚失敗：附近需要 2×3×2 空間，請站在空曠處再試一次。");
          break;
        }
        freeState.assistTargetId = null;
        freeState.freeAnchor = {
          x: freeState.entity.location.x,
          y: freeState.entity.location.y,
          z: freeState.entity.location.z
        };
        freeState.freeTarget = null;
        freeState.freeNextPickTick = 0;
        saveFreeRoamPref(true);
        updateBotNameTag(freeState);
        player.sendMessage("§a🌿 [專屬戰神AI] 已切換【自由活動】：會以現在的位置為中心在附近亂走，不會再貼著你。§7輸入 §eai跟隨§7 可叫回來。");
        break;
      }
      case 12: {
        despawnAiBot(player);
        break;
      }
    }
  }).catch((err) => {
    console.warn("[AiBot] openAiBotControlMenu error: " + err);
  });
}

export function openAiBlueprintSelectMenu(player) {
  if (!isAuthorizedAiOwner(player)) {
    rejectUnauthorized(player);
    return;
  }

  const form = new ActionFormData();
  form.title("§e🏗️ 選擇 AI 自動建造藍圖§r");
  form.body(
    "§f請選擇要讓 AI 建築師在您正前方 6 格處逐塊興建的建築藍圖：\n" +
    "§7(AI 將由下而上逐層擺放方塊，且嚴格遵守蘑菇 100×100 結界禁建保護)"
  );

  for (const bp of AI_BLUEPRINTS) {
    form.button(`§l${bp.name}§r\n§7${bp.desc}`, "textures/ui/hammer_l");
  }
  form.button("§8⬅ 返回 AI 控制台", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === AI_BLUEPRINTS.length) {
      system.runTimeout(() => openAiBotControlMenu(player), 2);
      return;
    }
    const chosen = AI_BLUEPRINTS[res.selection];
    if (chosen) {
      startAiBlueprintBuild(player, chosen.id);
    }
  }).catch((err) => {
    console.warn("[AiBot] openAiBlueprintSelectMenu error: " + err);
  });
}

// ============================================================================
// 公頻 AI 對話（v3.12）：任何玩家在公頻呼叫「小助手 / @bot / @ai / AI夥伴 / 機器人」
//   每次呼叫只送一次 DeepSeek，回覆直接貼回公頻。
//   設計原則：只聊天、不執行任何動作（LLM 回傳的 action 一律忽略），避免有人用
//   聊天指令讓機器人亂挖方塊或亂花錢。
// ============================================================================
const PUBLIC_CHAT_TRIGGERS = ["小助手", "@bot", "@ai", "ai夥伴", "機器人"];
const PUBLIC_CHAT_COOLDOWN_MS = 6000;
const PUBLIC_CHAT_WINDOW_MS = 60000;
const PUBLIC_CHAT_MAX_PER_WINDOW = 4;
const PUBLIC_CHAT_HOUR_MS = 3600000;
const PUBLIC_CHAT_MAX_PER_HOUR = 60;
const publicChat = {
  pending: null,
  lastGlobalAt: 0,
  lastOwnerReqAt: 0,
  hourHits: [],
  perPlayer: new Map(),
  history: new Map()
};

// AI 假人玩家（ai_player_bot\fake_player.js 用這個微軟帳號登入）
// 在線時，AI 回覆改由假人用真人聊天說出來；不在線就照舊用系統訊息。
const FAKE_PLAYER_NAMES = [globalThis.__WJ.botName];
const FAKE_PLAYER_SAY_MARKER = "[[BOTSAY]]";

function isFakePlayer(player) {
  return !!player && FAKE_PLAYER_NAMES.includes(player.name);
}

function getOnlineFakePlayer() {
  try {
    return world.getAllPlayers().find((p) => isFakePlayer(p) && p.isValid) || null;
  } catch (_) {
    return null;
  }
}

// 讓假人在公頻說一句話；假人不在線回傳 false
function fakePlayerSay(text) {
  const bot = getOnlineFakePlayer();
  if (!bot) return false;
  try {
    bot.sendMessage(FAKE_PLAYER_SAY_MARKER + String(text).replace(/[\r\n]+/g, " ").slice(0, 250));
    return true;
  } catch (_) {
    return false;
  }
}

// 假人（全自動生存）：
// - 進服 / 重生 → 生存模式，並把守護結界位置私訊給假人（假人不會在結界 100×100 內挖東西）
// - 有真人玩家在床上 → 假人暫時切旁觀者，免得擋住「全員睡覺跳過夜晚」；沒人睡了再切回生存
const FAKE_GM_SURVIVAL = mc.GameMode?.survival ?? mc.GameMode?.Survival ?? "survival";
const FAKE_GM_SPECTATOR = mc.GameMode?.spectator ?? mc.GameMode?.Spectator ?? "spectator";
let fakePlayerSleepSpectator = false;

function sendWardsToFakePlayer(p) {
  try {
    const wards = (getActiveWardsDebug() || [])
      .filter((w) => (w.dim || "minecraft:overworld") === "minecraft:overworld")
      .map((w) => ({ x: Math.round(w.x), z: Math.round(w.z) }));
    p.sendMessage("[[BOTWARDS]]" + JSON.stringify(wards));
  } catch (err) {
    console.warn("[AiBot] [FAKE_PLAYER] send wards failed: " + err);
  }
}

// 假人有沒有穿胸甲、背包有沒有劍（晚上要不要出去打怪的依據）
function fakePlayerArmed(p) {
  try {
    const eq = p.getComponent("minecraft:equippable");
    const chest = eq && eq.getEquipment(EquipmentSlot.Chest);
    if (!chest) return false;
    const inv = p.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it && /_sword$|longsword$/.test(it.typeId)) return true; // 2026-11-09：專屬模組長劍也算
    }
  } catch (_) {}
  return false;
}

// 假人最後一次死亡的時間：死後 4.5 分鐘內不因為「沒裝備」去休息，讓它先回去撿掉落物
// （以前死掉裝備全掉 → 立刻被判定沒裝備 → 切旁觀者休息 → 5 分鐘後掉落物消失，只能重買）
let fakePlayerLastDeathAt = 0;
try {
  world.afterEvents.entityDie.subscribe((ev) => {
    try {
      const e = ev.deadEntity;
      if (e && e.typeId === "minecraft:player" && isFakePlayer(e)) {
        fakePlayerLastDeathAt = Date.now();
        console.warn("[AiBot] [FAKE_PLAYER] died -> no rest for 4.5 min so it can recover its drops");
      }
    } catch (_) {}
  });
} catch (err) {
  console.warn("[AiBot] [FAKE_PLAYER] entityDie hook failed: " + err);
}

// 直接告訴假人程式現在該休息還是工作（比等遊戲模式封包可靠）
function tellFakePlayerRest(p, rest) {
  try { p.sendMessage("[[BOTREST]]" + (rest ? "1" : "0")); } catch (_) {}
}

world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  if (!isFakePlayer(p)) return;
  system.runTimeout(() => {
    try {
      if (!p.isValid) return;
      p.setGameMode(fakePlayerSleepSpectator ? FAKE_GM_SPECTATOR : FAKE_GM_SURVIVAL);
      tellFakePlayerRest(p, fakePlayerSleepSpectator);
      sendWardsToFakePlayer(p);
      console.warn("[AiBot] [FAKE_PLAYER] " + p.name + " spawned -> " + (fakePlayerSleepSpectator ? "resting (spectator)" : "survival (autonomous)"));
    } catch (err) {
      console.warn("[AiBot] [FAKE_PLAYER] spawn setup failed: " + err);
    }
  }, 20);
});

// 有真人在床上 → 假人「休息」（旁觀者、大腦暫停），不擋全員睡覺跳夜；沒人睡了就回去工作。
// 晚上不休息：晚上是假人的狩獵時間（打怪收集懸賞素材）。
system.runInterval(() => {
  const bot = getOnlineFakePlayer();
  if (!bot) { fakePlayerSleepSpectator = false; return; }
  let rest = false;
  try {
    const someoneSleeping = world.getAllPlayers().some((p) => !isFakePlayer(p) && p.isValid && p.isSleeping === true);
    // 晚上而且假人裝備不夠（沒胸甲或沒劍）→ 也休息；有裝備就出去狩獵
    const t = world.getTimeOfDay();
    const night = t >= 12500 && t < 23300;
    const recovering = Date.now() - fakePlayerLastDeathAt < 270000; // 剛死：先撿遺物
    rest = someoneSleeping || (night && !fakePlayerArmed(bot) && !recovering);
    // 2026-11-09：被玩家叫去「過來戰鬥」（假人程式會加 ia_bot_guard 標籤）→ 不休息
    if (bot.hasTag("ia_bot_guard")) rest = false;
  } catch (_) {}
  try {
    if (rest && !fakePlayerSleepSpectator) {
      fakePlayerSleepSpectator = true;
      bot.setGameMode(FAKE_GM_SPECTATOR);
      tellFakePlayerRest(bot, true);
      console.warn("[AiBot] [FAKE_PLAYER] someone is sleeping -> fake player rests (spectator)");
    } else if (!rest && fakePlayerSleepSpectator) {
      fakePlayerSleepSpectator = false;
      bot.setGameMode(FAKE_GM_SURVIVAL);
      tellFakePlayerRest(bot, false);
      console.warn("[AiBot] [FAKE_PLAYER] nobody sleeping -> fake player back to work (survival)");
    }
  } catch (err) {
    console.warn("[AiBot] [FAKE_PLAYER] sleep toggle failed: " + err);
  }
}, 40);

// 每 5 分鐘更新一次結界清單給假人
system.runInterval(() => {
  const bot = getOnlineFakePlayer();
  if (bot) sendWardsToFakePlayer(bot);
}, 6000);

function publicChatStripColors(s) {
  return String(s || "").replace(/§[0-9a-fk-or]/gi, "");
}

function handlePublicChatTrigger(player, rawMsg) {
  if (isFakePlayer(player)) return false; // 假人自己說的話不觸發 AI，避免自問自答
  if (getOnlineFakePlayer()) return false; // 假人在線時由 fake_player.js 自己聽公頻回話，避免回兩次
  const text = publicChatStripColors(rawMsg).trim();
  if (!text || text.length > 200) return false;
  const lower = text.toLowerCase();
  let hit = false;
  for (const t of PUBLIC_CHAT_TRIGGERS) {
    if (lower.includes(t)) { hit = true; break; }
  }
  if (!hit) return false;

  const now = Date.now();
  if (now - publicChat.lastOwnerReqAt < 15000) return true;
  if (publicChat.pending && now - publicChat.pending.at < 45000) return true;
  if (now - publicChat.lastGlobalAt < PUBLIC_CHAT_COOLDOWN_MS) return true;

  publicChat.hourHits = (publicChat.hourHits || []).filter((t) => now - t < PUBLIC_CHAT_HOUR_MS);
  if (publicChat.hourHits.length >= PUBLIC_CHAT_MAX_PER_HOUR) return true;
  const recent = (publicChat.perPlayer.get(player.name) || []).filter((t) => now - t < PUBLIC_CHAT_WINDOW_MS);
  if (recent.length >= PUBLIC_CHAT_MAX_PER_WINDOW) {
    player.sendMessage("§7[AI夥伴] 你問得太快了，先讓我喘口氣（每分鐘最多 4 句）。");
    return true;
  }
  publicChat.hourHits.push(now);
  recent.push(now);
  publicChat.perPlayer.set(player.name, recent);
  publicChat.lastGlobalAt = now;

  const ask = text.replace(/小助手|@bot|@ai|ai夥伴|機器人/gi, "").trim() || "跟我打個招呼";

  let hpVal = 20;
  try {
    const hc = player.getComponent("minecraft:health");
    if (hc) hpVal = Math.round(hc.currentValue);
  } catch (_) {}
  let viewInfo = "無";
  try {
    const hitBlk = player.getBlockFromViewDirection({ maxDistance: 6, includeLiquidBlocks: true });
    if (hitBlk && hitBlk.block) viewInfo = hitBlk.block.typeId.replace("minecraft:", "");
  } catch (_) {}
  let invCount = 0;
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) { if (inv.getItem(i)) invCount++; }
    }
  } catch (_) {}

  const reqId = "pc-" + now;
  publicChat.pending = { reqId: reqId, name: player.name, text: ask, at: now };
  const prompt =
    "【公頻聊天模式】玩家 " + player.name + " 在公頻對你（AI 夥伴）說：「" + ask + "」。" +
    "請用繁體中文、25 字以內、幽默但不油膩地回他一句，直接稱呼對方為 " + player.name +
    "；action 必須是 NONE，不要執行任何動作，也不要提到其他玩家。";

  console.warn("[GEMINI_LLM_REQ] " + JSON.stringify({
    reqId: reqId,
    type: "PUBLIC_CHAT",
    player: player.name,
    dim: player.dimension.id.replace("minecraft:", ""),
    x: Math.round(player.location.x),
    y: Math.round(player.location.y),
    z: Math.round(player.location.z),
    hp: hpVal,
    mode: "CHAT",
    autoHarvest: false,
    killed: 0,
    harvested: 0,
    hostiles: "無",
    view: viewInfo,
    inv: invCount + " 格有物品",
    entities: [],
    prompt: prompt
  }));
  return true;
}

console.warn("[AiBot] [CHAT_API] beforeEvents.chatSend=" + !!world.beforeEvents?.chatSend + " afterEvents.chatSend=" + !!world.afterEvents?.chatSend);

// 聊天指令快速觸發 (僅限 主人)
if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const rawMsg = (ev.message || "").trim();
    const raw = rawMsg.toLowerCase();
    const player = ev.sender;
    if (!player || !player.isValid) return;

    const menuTriggers = [
      "!bot", "!ai", ".bot", ".ai", "/bot", "/ai",
      "ai", "bot", "機器人", "ai夥伴", "召喚ai"
    ];
    if (menuTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        openAiBotControlMenu(player);
      });
      return;
    }

    // 夜間全自動託管快捷觸發
    const autopilotTriggers = [
      "託管", "接管", "掛機", "過夜", "夜間託管", "自動探索", "autopilot", "!autopilot", "!bot auto"
    ];
    if (autopilotTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => startOvernightAutopilot(player, "ALL_IN_ONE"));
      return;
    }

    const netherAutopilotTriggers = [
      "拆地獄", "地獄託管", "地獄探索", "!bot nether"
    ];
    if (netherAutopilotTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => startOvernightAutopilot(player, "NETHER_ONLY"));
      return;
    }

    const stopAutopilotTriggers = [
      "回基地", "回家", "停止託管", "結束託管", "取消託管", "stop", "!stop"
    ];
    if (stopAutopilotTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => stopOvernightAutopilot(player, true));
      return;
    }

    const vaultTriggers = [
      "看倉庫", "物資箱", "倉庫", "vault", "!vault"
    ];
    if (vaultTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => teleportToHomeVault(player));
      return;
    }

    if (raw === "重設倉庫" || raw === "設倉庫" || raw === "綁定箱子") {
      ev.cancel = true;
      system.run(() => initHomeVault(player, true));
      return;
    }

    if (raw === "整地" || raw === "挖平" || raw === "削山" || raw.startsWith("整地 ") || raw.startsWith("挖平 ")) {
      ev.cancel = true;
      const nums = (raw.match(/-?\d+/g) || []).map((n) => parseInt(n, 10));
      const targetY = nums.length >= 1 ? nums[0] : null;
      const radius = nums.length >= 2 ? nums[1] : null;
      system.run(() => startTerrainFlatten(player, targetY, radius));
      return;
    }

    if (raw === "還原地形" || raw === "地形還原" || raw === "還原山脈" || raw === "復原地形" || raw === "山脈還原") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        startPolygonTerrainRestore(player);
      });
      return;
    }

    if (raw === "挖礦測試" || raw === "ai挖礦測試" || raw === "方塊測試" || raw === "破方塊測試" || raw === "整地測試") {
      ev.cancel = true;
      system.run(() => runBlockEditSelfTest(player));
      return;
    }

    // 🩺 AI 診斷：一次看出「為什麼沒挖礦／沒打怪」
    if (
      raw === "ai狀態" || raw === "ai診斷" || raw === "ai状态" || raw === "戦神ai狀態" ||
      raw === "戰神ai狀態" || raw === "!bot diag" || raw === "!ai diag"
    ) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const report = buildAiDiagnostics(player);
        for (const line of report) player.sendMessage(line);
        try {
          console.warn("[AiCompanionBot][DIAG] " + report.map(s => s.replace(/§./g, "")).join(" | "));
        } catch (_) {}
      });
      return;
    }

    if (raw === "!bot llm" || raw === "!ai llm" || raw === "ai llm" || raw === "gemini") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        openGeminiLlmPromptMenu(player);
      });
      return;
    }

    const dragonTriggers = [
      "!bot dragon", "!ai dragon", "ai屠龍", "自動屠龍", "打終界龍", "!dragon"
    ];
    if (dragonTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        getOrSpawnAiBot(player, "DRAGON_SLAYER");
        player.sendMessage("§d🤖 [專屬戰神AI] 已啟動【🐉 全自動屠龍模式】！");
      });
      return;
    }

    if (raw === "!bot end" || raw === "ai終界" || raw === "遠征終界") {
      ev.cancel = true;
      system.run(() => startEndDragonExpedition(player));
      return;
    }

    const buildTriggers = [
      "!bot build", "!ai build", "ai蓋房", "自動蓋房", "ai建築"
    ];
    if (buildTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => openAiBlueprintSelectMenu(player));
      return;
    }

    // ⛩️ 一鍵蓋東方殿閣神社（免開選單、0 Token）
    if (raw === "蓋神殿" || raw === "蓋神社" || raw === "建廟" || raw === "蓋廟" || raw === "!bot temple") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        startAiBlueprintBuild(player, "temple");
      });
      return;
    }

    // ⛩️ 一鍵蓋「NBT 轉換」的櫻花日式大宅（免開選單、0 Token）
    const houseTriggers = [
      "蓋日式大宅", "日式大宅", "蓋大宅", "蓋櫻花大宅", "櫻花大宅",
      "!bot house", "!bot japanese", "!bot 大宅", "!bot 日式大宅"
    ];
    if (houseTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        startAiBlueprintBuild(player, "japanese_house_big");
      });
      return;
    }

    // 🏮 內裝補強：站在屋子中央（1F 地板）使用，只會放家具、不會覆蓋原有方塊
    const interiorTriggers = [
      "內裝", "裝潢", "佈置", "蓋內裝", "日式內裝", "內裝日式大宅",
      "!bot interior", "!bot 內裝"
    ];
    if (interiorTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        startAiBlueprintBuild(player, "japanese_house_interior");
      });
      return;
    }

    // !bot build <藍圖id>：直接指定要蓋哪一張藍圖（例如 !bot build japanese_house_big）
    const buildIdMatch = raw.match(/^!(?:bot|ai) build\s+([a-z0-9_\-]+)$/);
    if (buildIdMatch) {
      ev.cancel = true;
      system.run(() => startAiBlueprintBuild(player, buildIdMatch[1]));
      return;
    }

    if (raw === "!bot mine" || raw === "ai挖礦" || raw === "ai砍樹") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const s = getOrSpawnAiBot(player, "GUARD");
        if (s) {
          // v3.7：改成「切換」而不是永遠開啟，方便隨時關掉避免 AI 改地形
          s.autoHarvest = !s.autoHarvest;
          saveAutoHarvestPref(s.autoHarvest);
          saveFreeRoamPref(false);
          updateBotNameTag(s);
          player.sendMessage(
            s.autoHarvest
              ? "§a🪓 [專屬戰神AI] 已開啟【10格全自動連根砍樹 ＋ 礦脈連採】模式！（再輸入一次可關閉）"
              : "§7🛑 [專屬戰神AI] 已關閉自動採集，AI 不會再主動破壞方塊。"
          );
        }
      });
      return;
    }

    // 🌿 自由活動：讓 AI 以目前位置為中心自己散步（不再跟著主人）
    const freeRoamTriggers = ["ai自由", "自由活動", "放風", "ai放風", "ai散步", "自由行動"];
    if (freeRoamTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const s = getOrSpawnAiBot(player, "FREE");
        if (!s || !s.entity || !s.entity.isValid) {
          player.sendMessage("§c⚠️ [專屬戰神AI] 召喚失敗：附近需要 2×3×2 空間，請站在空曠處再試一次。");
          return;
        }
        s.assistTargetId = null;
        s.freeAnchor = { x: s.entity.location.x, y: s.entity.location.y, z: s.entity.location.z };
        s.freeTarget = null;
        s.freeNextPickTick = 0;
        saveFreeRoamPref(true);
        updateBotNameTag(s);
        player.sendMessage("§a🌿 [專屬戰神AI] 已切換【自由活動】：會在附近自己亂走，不會再跟著你。§7輸入 §eai跟隨§7 可叫回來。");
      });
      return;
    }

    // ⚡ 叫回護衛：從自由活動切回貼身跟隨
    const followTriggers = ["ai跟隨", "ai歸隊", "跟隨我", "叫回來", "ai回來身邊"];
    if (followTriggers.includes(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const s = getOrSpawnAiBot(player, "GUARD");
        if (!s || !s.entity || !s.entity.isValid) {
          player.sendMessage("§c⚠️ [專屬戰神AI] 召喚失敗：附近需要 2×3×2 空間，請站在空曠處再試一次。");
          return;
        }
        s.freeAnchor = null;
        s.freeTarget = null;
        saveFreeRoamPref(false);
        updateBotNameTag(s);
        player.sendMessage("§c⚡ [專屬戰神AI] 已切換回【貼身護衛】：會跟在你身旁並自動清怪。§7輸入 §eai自由§7 可再放他出去散步。");
      });
      return;
    }

    // 🤝 臨時借出 AI 給其他線上玩家（0 Token，時間到自動收回）
    if (/^(借給|借出|ai借給|支援)\s+\S/.test(raw)) {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const parts = raw.split(/\s+/).slice(1);
        const nameQuery = parts[0] || "";
        const taskWord = (parts[1] || "").toLowerCase();
        const target = findOnlinePlayerByName(nameQuery);
        if (!target) {
          player.sendMessage(`§c🤝 [臨時借出] 找不到線上玩家「${nameQuery}」。用法：§f借給 玩家名 [打怪|補血|採集]`);
          return;
        }
        const taskMap = {
          打怪: "GUARD", 護衛: "GUARD", guard: "GUARD",
          治療: "HEAL", 補血: "HEAL", heal: "HEAL",
          採集: "HARVEST", 挖礦: "HARVEST", 砍樹: "HARVEST", harvest: "HARVEST"
        };
        startAssistPlayer(player, target, taskMap[taskWord] || "GUARD", 10);
      });
      return;
    }

    if (raw === "ai回來" || raw === "收回支援" || raw === "取消借出" || raw === "召回ai") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        stopAssistPlayer(player);
      });
      return;
    }

    if (raw === "借出狀態" || raw === "支援狀態") {
      ev.cancel = true;
      system.run(() => {
        if (!isAuthorizedAiOwner(player)) {
          rejectUnauthorized(player);
          return;
        }
        const s = activeBots.get(player.id);
        if (!s || s.mode !== "ASSIST") {
          player.sendMessage("§7🤝 [臨時借出] 目前沒有把 AI 借給任何人。用法：§f借給 玩家名 [打怪|補血|採集]");
          return;
        }
        const remainMin = Math.max(0, Math.ceil(((s.assistExpiresTick || 0) - system.currentTick) / 1200));
        player.sendMessage(
          `§b🤝 [臨時借出] AI 目前借給 §e${s.assistTargetName}§b（${ASSIST_TASK_LABELS[s.assistTask] || "護衛"}），剩 §e${remainMin}§b 分鐘。§7輸入 §fai回來§7 可提前收回。`
        );
      });
      return;
    }

    if (raw === "!bot undo" || raw === "!ai undo" || raw === "ai拆除") {
      ev.cancel = true;
      system.run(() => undoLastAiBuild(player));
      return;
    }

    if (raw === "!bot stop" || raw === "!ai stop" || raw === "ai收回" || raw === "收回ai") {
      ev.cancel = true;
      system.run(() => despawnAiBot(player));
      return;
    }

    // 自然語言直接呼叫 Gemini LLM：例如輸入 "ai 幫我蓋一座涼亭" 或 "!ai 現在附近安全嗎"
    if (raw.startsWith("ai ") || raw.startsWith("!ai ") || raw.startsWith("!bot ") || raw.startsWith("gemini ")) {
      ev.cancel = true;
      const customPrompt = rawMsg.replace(/^(!ai|!bot|ai|gemini)\s+/i, "").trim();
      if (customPrompt) {
        system.run(() => {
          if (!isAuthorizedAiOwner(player)) {
            rejectUnauthorized(player);
            return;
          }
          sendGeminiLlmRequest(player, customPrompt, "CHAT_NL");
        });
      }
      return;
    }

    // 公頻聊天：不是控制指令、但有叫到 AI 夥伴 → 交給 DeepSeek 回一句
    try {
      if (handlePublicChatTrigger(player, rawMsg)) return;
    } catch (err) {
      console.warn("[AiBot] public chat trigger error: " + err);
    }
  });
}

// 註冊官方 Slash 指令 (/ia:主人, /ia:aibot, /ia:godai, /ia:bot, /ia:ai)
if (system.beforeEvents?.startup) {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    if (!customCommandRegistry || typeof customCommandRegistry.registerCommand !== "function") return;
    const cmds = [
      { name: "ia:主人", desc: "打開 主人 專屬戰神 AI 控制台 (夜間託管/Gemini LLM/秒怪/屠龍)" },
      { name: "ia:aibot", desc: "打開 主人 專屬戰神 AI 控制台 (夜間託管/Gemini LLM/秒怪/屠龍)" },
      { name: "ia:godai", desc: "打開 主人 專屬戰神 AI 控制台 (夜間託管/Gemini LLM/秒怪/屠龍)" },
      { name: "ia:bot", desc: "打開 主人 專屬戰神 AI 控制台 (夜間託管/Gemini LLM/秒怪/屠龍)" },
      { name: "ia:ai", desc: "打開 主人 專屬戰神 AI 控制台 (夜間託管/Gemini LLM/秒怪/屠龍)" }
    ];
    for (const c of cmds) {
      try {
        customCommandRegistry.registerCommand({
          name: c.name,
          description: c.desc,
          permissionLevel: mc.CommandPermissionLevel?.Any ?? 0,
          cheatsRequired: false
        }, (origin) => {
          const p = origin.sourceEntity || origin.entity;
          if (p) {
            system.run(() => openAiBotControlMenu(p));
          }
          return { status: mc.CustomCommandStatus?.Success ?? 0 };
        });
      } catch (_) {}
    }
  });
}

console.warn("[AiCompanionBot] 👑 主人 專屬戰神 AI 夥伴系統 v3.11 (佇列式挖礦＋結界內可挖礦石＋召喚防呆＋ai狀態診斷) 已啟動！");


// ⛩️ 櫻花日式大宅（japanese_house_big）
// 由 NBT 結構檔自動轉換成「AI 建築師逐塊施工」用的藍圖，請勿手動編輯。
// 來源：japanese_house_big_l61xcixk47.nbt（結構 27x23x27、4462 個方塊）
// 產生：tools/convert.py
// ⛩️ 櫻花日式大宅（japanese_house_big）
// 由 NBT 結構檔自動轉換成「AI 建築師逐塊施工」用的藍圖，請勿手動編輯。
// 來源：japanese_house_big_l61xcixk47.nbt（結構 27x23x27、4462 個方塊）
// 產生：tools/convert.py
// >>> NBT-BLUEPRINT japanese_house_big begin（以下由 tools/interior.py 自動產生，勿手改）
const JAPANESE_HOUSE_BLUEPRINT = {
  id: "japanese_house_big",
  name: "⛩️ 櫻花日式大宅（27×23×27・含和室內裝）",
  desc: "外殼＋榻榻米大廳、壁龕、看台茶室、3F 臥室書房、4F 神社（4588 格）",
  radiusX: 13,
  radiusZ: 13,
  size: [27, 23, 27],
  totalBlocks: 4588,
  front: [0, -1],
  palette: [
    // minecraft:grass_block
    ["grass_block", "grass_block", "grass_block", "grass_block"],
    // minecraft:cobblestone
    ["cobblestone", "cobblestone", "cobblestone", "cobblestone"],
    // minecraft:dirt
    ["dirt", "dirt", "dirt", "dirt"],
    // minecraft:stone_bricks
    ["stone_bricks", "stone_bricks", "stone_bricks", "stone_bricks"],
    // minecraft:polished_andesite
    ["polished_andesite", "polished_andesite", "polished_andesite", "polished_andesite"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]"],
    // minecraft:stripped_cherry_log
    ["stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]"],
    // minecraft:polished_deepslate
    ["polished_deepslate", "polished_deepslate", "polished_deepslate", "polished_deepslate"],
    // minecraft:calcite
    ["calcite", "calcite", "calcite", "calcite"],
    // minecraft:cherry_leaves
    ["cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]"],
    // minecraft:cherry_slab
    ["cherry_planks", "cherry_planks", "cherry_planks", "cherry_planks"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]"],
    // minecraft:cherry_planks
    ["cherry_planks", "cherry_planks", "cherry_planks", "cherry_planks"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]"],
    // minecraft:cherry_leaves
    ["cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]"],
    // minecraft:dark_oak_slab
    ["dark_oak_planks", "dark_oak_planks", "dark_oak_planks", "dark_oak_planks"],
    // minecraft:dark_oak_planks
    ["dark_oak_planks", "dark_oak_planks", "dark_oak_planks", "dark_oak_planks"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate", "polished_deepslate", "polished_deepslate", "polished_deepslate"],
    // minecraft:stripped_cherry_log
    ["stripped_cherry_log [\"pillar_axis\"=\"x\"]", "stripped_cherry_log [\"pillar_axis\"=\"z\"]", "stripped_cherry_log [\"pillar_axis\"=\"x\"]", "stripped_cherry_log [\"pillar_axis\"=\"z\"]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:mud
    ["mud", "mud", "mud", "mud"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:pink_petals
    ["pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]"],
    // minecraft:pink_petals
    ["pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:ladder
    ["ladder [\"facing_direction\"=2]", "ladder [\"facing_direction\"=5]", "ladder [\"facing_direction\"=3]", "ladder [\"facing_direction\"=4]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]"],
    // minecraft:cherry_slab
    ["cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:lantern
    ["lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]"],
    // minecraft:lantern
    ["lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_slab
    ["cherry_slab", "cherry_slab", "cherry_slab", "cherry_slab"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:chain
    ["chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate_slab", "polished_deepslate_slab", "polished_deepslate_slab", "polished_deepslate_slab"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_slab
    ["dark_oak_slab", "dark_oak_slab", "dark_oak_slab", "dark_oak_slab"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:light
    ["light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]"],
    // minecraft:bell
    ["bell [\"attachment\"=\"hanging\",\"direction\"=1]", "bell [\"attachment\"=\"hanging\",\"direction\"=2]", "bell [\"attachment\"=\"hanging\",\"direction\"=3]", "bell [\"attachment\"=\"hanging\",\"direction\"=0]"],
    // 內裝:stripped_cherry_log
    ["stripped_cherry_log", "stripped_cherry_log", "stripped_cherry_log", "stripped_cherry_log"],
    // 內裝:cherry_log
    ["cherry_log", "cherry_log", "cherry_log", "cherry_log"],
    // 內裝:dark_oak_slab
    ["dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]"],
    // 內裝:pink_carpet
    ["pink_carpet", "pink_carpet", "pink_carpet", "pink_carpet"],
    // 內裝:chiseled_bookshelf
    ["chiseled_bookshelf", "chiseled_bookshelf", "chiseled_bookshelf", "chiseled_bookshelf"],
    // 內裝:flower_pot
    ["flower_pot", "flower_pot", "flower_pot", "flower_pot"],
    // 內裝:cherry_slab
    ["cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]"],
    // 內裝:smoker
    ["smoker [\"facing_direction\"=3]", "smoker [\"facing_direction\"=4]", "smoker [\"facing_direction\"=2]", "smoker [\"facing_direction\"=5]"],
    // 內裝:crafting_table
    ["crafting_table", "crafting_table", "crafting_table", "crafting_table"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]", "barrel [\"facing_direction\"=2,\"open_bit\"=false]", "barrel [\"facing_direction\"=5,\"open_bit\"=false]"],
    // 內裝:cauldron
    ["cauldron", "cauldron", "cauldron", "cauldron"],
    // 內裝:chest
    ["chest [\"facing_direction\"=2]", "chest [\"facing_direction\"=5]", "chest [\"facing_direction\"=3]", "chest [\"facing_direction\"=4]"],
    // 內裝:ladder
    ["ladder [\"facing_direction\"=5]", "ladder [\"facing_direction\"=3]", "ladder [\"facing_direction\"=4]", "ladder [\"facing_direction\"=2]"],
    // 內裝:bed
    ["bed [\"direction\"=2,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=3,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=0,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=1,\"head_piece_bit\"=false,\"occupied_bit\"=false]"],
    // 內裝:bed
    ["bed [\"direction\"=2,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=3,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=0,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=1,\"head_piece_bit\"=true,\"occupied_bit\"=false]"],
    // 內裝:lectern
    ["lectern [\"direction\"=0]", "lectern [\"direction\"=1]", "lectern [\"direction\"=2]", "lectern [\"direction\"=3]"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=5,\"open_bit\"=false]", "barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]", "barrel [\"facing_direction\"=2,\"open_bit\"=false]"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=2,\"open_bit\"=false]", "barrel [\"facing_direction\"=5,\"open_bit\"=false]", "barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]"],
    // 內裝:candle
    ["candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]"]
  ],
  blocks: [0,0,0,0,0,0,1,0,0,0,2,0,0,0,3,0,0,0,4,0,0,0,5,0,0,0,6,0,0,0,7,0,0,0,8,0,0,0,9,0,0,0,10,0,0,0,11,0,0,0,12,0,0,0,13,0,0,0,14,0,0,0,15,0,0,0,16,0,0,0,17,0,0,0,18,0,0,0,19,0,0,0,20,0,0,0,21,0,0,0,22,0,0,0,23,0,0,0,24,0,0,0,25,0,0,0,26,0,1,0,0,0,1,0,1,1,1,0,2,1,1,0,3,1,1,0,4,0,1,0,5,1,1,0,6,1,1,0,7,1,1,0,8,1,1,0,9,0,1,0,10,1,1,0,11,1,1,0,12,1,1,0,13,1,1,0,14,1,1,0,15,1,1,0,16,1,1,0,17,0,1,0,18,1,1,0,19,1,1,0,20,1,1,0,21,1,1,0,22,0,1,0,23,1,1,0,24,1,1,0,25,1,1,0,26,0,2,0,0,0,2,0,1,1,2,0,2,2,2,0,3,1,2,0,4,1,2,0,5,1,2,0,6,2,2,0,7,2,2,0,8,1,2,0,9,1,2,0,10,1,2,0,11,2,2,0,12,2,2,0,13,2,2,0,14,2,2,0,15,2,2,0,16,1,2,0,17,1,2,0,18,1,2,0,19,2,2,0,20,2,2,0,21,1,2,0,22,1,2,0,23,1,2,0,24,2,2,0,25,1,2,0,26,0,3,0,0,0,3,0,1,1,3,0,2,1,3,0,3,2,3,0,4,2,3,0,5,2,3,0,6,2,3,0,7,2,3,0,8,2,3,0,9,2,3,0,10,2,3,0,11,2,3,0,12,2,3,0,13,2,3,0,14,2,3,0,15,2,3,0,16,2,3,0,17,2,3,0,18,2,
      3,0,19,2,3,0,20,2,3,0,21,2,3,0,22,2,3,0,23,2,3,0,24,1,3,0,25,1,3,0,26,0,4,0,0,0,4,0,1,0,4,0,2,1,4,0,3,2,4,0,4,1,4,0,5,1,4,0,6,1,4,0,7,1,4,0,8,1,4,0,9,1,4,0,10,1,4,0,11,1,4,0,12,2,4,0,13,2,4,0,14,2,4,0,15,1,4,0,16,1,4,0,17,1,4,0,18,1,4,0,19,1,4,0,20,1,4,0,21,1,4,0,22,1,4,0,23,2,4,0,24,1,4,0,25,0,4,0,26,0,5,0,0,0,5,0,1,1,5,0,2,1,5,0,3,2,5,0,4,1,5,0,5,2,5,0,6,2,5,0,7,2,5,0,8,2,5,0,9,2,5,0,10,2,5,0,11,2,5,0,12,2,5,0,13,2,5,0,14,2,5,0,15,1,5,0,16,2,5,0,17,2,5,0,18,2,5,0,19,2,5,0,20,2,5,0,21,2,5,0,22,1,5,0,23,2,5,0,24,1,5,0,25,1,5,0,26,0,6,0,0,0,6,0,1,1,6,0,2,2,6,0,3,2,6,0,4,1,6,0,5,2,6,0,6,2,6,0,7,2,6,0,8,2,6,0,9,2,6,0,10,2,6,0,11,2,6,0,12,2,6,0,13,2,6,0,14,2,6,0,15,1,6,0,16,2,6,0,17,2,6,0,18,2,6,0,19,2,6,0,20,2,6,0,21,2,6,0,22,1,6,0,23,2,6,0,24,2,6,0,25,1,6,0,26,0,7,0,0,0,7,0,1,1,7,0,2,2,7,0,3,2,7,0,4,1,7,0,5,2,7,0,6,2,7,0,7,2,7,0,8,2,7,0,9,2,7,0,10,2,
      7,0,11,2,7,0,12,2,7,0,13,2,7,0,14,2,7,0,15,2,7,0,16,2,7,0,17,2,7,0,18,2,7,0,19,2,7,0,20,2,7,0,21,2,7,0,22,1,7,0,23,2,7,0,24,2,7,0,25,1,7,0,26,0,8,0,0,0,8,0,1,1,8,0,2,1,8,0,3,2,8,0,4,1,8,0,5,2,8,0,6,2,8,0,7,2,8,0,8,2,8,0,9,2,8,0,10,2,8,0,11,2,8,0,12,2,8,0,13,2,8,0,14,2,8,0,15,2,8,0,16,2,8,0,17,2,8,0,18,2,8,0,19,2,8,0,20,2,8,0,21,2,8,0,22,1,8,0,23,2,8,0,24,1,8,0,25,1,8,0,26,0,9,0,0,0,9,0,1,0,9,0,2,1,9,0,3,2,9,0,4,1,9,0,5,2,9,0,6,2,9,0,7,2,9,0,8,2,9,0,9,2,9,0,10,2,9,0,11,2,9,0,12,2,9,0,13,2,9,0,14,2,9,0,15,1,9,0,16,2,9,0,17,2,9,0,18,2,9,0,19,2,9,0,20,2,9,0,21,2,9,0,22,1,9,0,23,2,9,0,24,1,9,0,25,0,9,0,26,0,10,0,0,0,10,0,1,1,10,0,2,1,10,0,3,2,10,0,4,1,10,0,5,2,10,0,6,2,10,0,7,2,10,0,8,2,10,0,9,2,10,0,10,2,10,0,11,2,10,0,12,2,10,0,13,2,10,0,14,2,10,0,15,1,10,0,16,2,10,0,17,2,10,0,18,2,10,0,19,2,10,0,20,2,10,0,21,2,10,0,22,1,10,0,23,2,10,0,24,1,10,0,25,1,10,0,26,0,11,0,0,1,11,0,1,1,11,0,2,2,
      11,0,3,2,11,0,4,1,11,0,5,2,11,0,6,2,11,0,7,2,11,0,8,2,11,0,9,2,11,0,10,2,11,0,11,2,11,0,12,2,11,0,13,2,11,0,14,2,11,0,15,1,11,0,16,2,11,0,17,2,11,0,18,2,11,0,19,2,11,0,20,2,11,0,21,2,11,0,22,1,11,0,23,2,11,0,24,2,11,0,25,1,11,0,26,0,12,0,0,1,12,0,1,2,12,0,2,2,12,0,3,2,12,0,4,2,12,0,5,2,12,0,6,2,12,0,7,2,12,0,8,2,12,0,9,2,12,0,10,2,12,0,11,2,12,0,12,2,12,0,13,2,12,0,14,2,12,0,15,2,12,0,16,1,12,0,17,1,12,0,18,2,12,0,19,2,12,0,20,2,12,0,21,2,12,0,22,1,12,0,23,2,12,0,24,2,12,0,25,1,12,0,26,0,13,0,0,1,13,0,1,2,13,0,2,2,13,0,3,2,13,0,4,2,13,0,5,2,13,0,6,2,13,0,7,2,13,0,8,2,13,0,9,2,13,0,10,2,13,0,11,2,13,0,12,2,13,0,13,2,13,0,14,2,13,0,15,2,13,0,16,2,13,0,17,2,13,0,18,1,13,0,19,1,13,0,20,1,13,0,21,1,13,0,22,1,13,0,23,2,13,0,24,2,13,0,25,1,13,0,26,0,14,0,0,1,14,0,1,2,14,0,2,2,14,0,3,2,14,0,4,2,14,0,5,2,14,0,6,2,14,0,7,2,14,0,8,2,14,0,9,2,14,0,10,2,14,0,11,2,14,0,12,2,14,0,13,2,14,0,14,2,14,0,15,2,14,0,16,1,14,0,17,1,14,0,18,2,14,0,19,2,14,0,20,2,14,0,21,2,
      14,0,22,1,14,0,23,2,14,0,24,2,14,0,25,1,14,0,26,0,15,0,0,1,15,0,1,1,15,0,2,2,15,0,3,2,15,0,4,1,15,0,5,2,15,0,6,2,15,0,7,2,15,0,8,2,15,0,9,2,15,0,10,2,15,0,11,2,15,0,12,2,15,0,13,2,15,0,14,2,15,0,15,1,15,0,16,2,15,0,17,2,15,0,18,2,15,0,19,2,15,0,20,2,15,0,21,2,15,0,22,1,15,0,23,2,15,0,24,2,15,0,25,1,15,0,26,0,16,0,0,0,16,0,1,1,16,0,2,1,16,0,3,2,16,0,4,1,16,0,5,2,16,0,6,2,16,0,7,2,16,0,8,2,16,0,9,2,16,0,10,2,16,0,11,2,16,0,12,2,16,0,13,2,16,0,14,2,16,0,15,1,16,0,16,2,16,0,17,2,16,0,18,2,16,0,19,2,16,0,20,2,16,0,21,2,16,0,22,1,16,0,23,2,16,0,24,1,16,0,25,1,16,0,26,0,17,0,0,0,17,0,1,0,17,0,2,1,17,0,3,2,17,0,4,1,17,0,5,2,17,0,6,2,17,0,7,2,17,0,8,2,17,0,9,2,17,0,10,2,17,0,11,2,17,0,12,2,17,0,13,2,17,0,14,2,17,0,15,1,17,0,16,2,17,0,17,2,17,0,18,2,17,0,19,2,17,0,20,2,17,0,21,2,17,0,22,1,17,0,23,2,17,0,24,1,17,0,25,0,17,0,26,0,18,0,0,0,18,0,1,1,18,0,2,1,18,0,3,2,18,0,4,1,18,0,5,2,18,0,6,2,18,0,7,2,18,0,8,2,18,0,9,2,18,0,10,2,18,0,11,2,18,0,12,2,18,0,13,2,
      18,0,14,2,18,0,15,2,18,0,16,2,18,0,17,2,18,0,18,2,18,0,19,2,18,0,20,2,18,0,21,2,18,0,22,1,18,0,23,2,18,0,24,1,18,0,25,1,18,0,26,0,19,0,0,0,19,0,1,1,19,0,2,2,19,0,3,2,19,0,4,1,19,0,5,2,19,0,6,2,19,0,7,2,19,0,8,2,19,0,9,2,19,0,10,2,19,0,11,2,19,0,12,2,19,0,13,2,19,0,14,2,19,0,15,2,19,0,16,2,19,0,17,2,19,0,18,2,19,0,19,2,19,0,20,2,19,0,21,2,19,0,22,1,19,0,23,2,19,0,24,2,19,0,25,1,19,0,26,0,20,0,0,0,20,0,1,1,20,0,2,2,20,0,3,2,20,0,4,1,20,0,5,2,20,0,6,2,20,0,7,2,20,0,8,2,20,0,9,2,20,0,10,2,20,0,11,2,20,0,12,2,20,0,13,2,20,0,14,2,20,0,15,1,20,0,16,2,20,0,17,2,20,0,18,2,20,0,19,2,20,0,20,2,20,0,21,2,20,0,22,1,20,0,23,2,20,0,24,2,20,0,25,1,20,0,26,0,21,0,0,0,21,0,1,1,21,0,2,1,21,0,3,2,21,0,4,1,21,0,5,2,21,0,6,2,21,0,7,2,21,0,8,2,21,0,9,2,21,0,10,2,21,0,11,2,21,0,12,2,21,0,13,2,21,0,14,2,21,0,15,1,21,0,16,2,21,0,17,2,21,0,18,2,21,0,19,2,21,0,20,2,21,0,21,2,21,0,22,1,21,0,23,2,21,0,24,1,21,0,25,1,21,0,26,0,22,0,0,0,22,0,1,0,22,0,2,1,22,0,3,2,22,0,4,1,22,0,5,1,
      22,0,6,1,22,0,7,1,22,0,8,1,22,0,9,1,22,0,10,1,22,0,11,1,22,0,12,2,22,0,13,2,22,0,14,2,22,0,15,1,22,0,16,1,22,0,17,1,22,0,18,1,22,0,19,1,22,0,20,1,22,0,21,1,22,0,22,1,22,0,23,2,22,0,24,1,22,0,25,0,22,0,26,0,23,0,0,0,23,0,1,1,23,0,2,1,23,0,3,2,23,0,4,2,23,0,5,2,23,0,6,2,23,0,7,2,23,0,8,2,23,0,9,2,23,0,10,2,23,0,11,2,23,0,12,2,23,0,13,2,23,0,14,2,23,0,15,2,23,0,16,2,23,0,17,2,23,0,18,2,23,0,19,2,23,0,20,2,23,0,21,2,23,0,22,2,23,0,23,2,23,0,24,1,23,0,25,1,23,0,26,0,24,0,0,0,24,0,1,1,24,0,2,2,24,0,3,1,24,0,4,1,24,0,5,1,24,0,6,2,24,0,7,2,24,0,8,1,24,0,9,1,24,0,10,1,24,0,11,2,24,0,12,2,24,0,13,2,24,0,14,2,24,0,15,2,24,0,16,1,24,0,17,1,24,0,18,1,24,0,19,2,24,0,20,2,24,0,21,1,24,0,22,1,24,0,23,1,24,0,24,2,24,0,25,1,24,0,26,0,25,0,0,0,25,0,1,1,25,0,2,1,25,0,3,1,25,0,4,0,25,0,5,1,25,0,6,1,25,0,7,1,25,0,8,1,25,0,9,0,25,0,10,1,25,0,11,1,25,0,12,1,25,0,13,1,25,0,14,1,25,0,15,1,25,0,16,1,25,0,17,0,25,0,18,1,25,0,19,1,25,0,20,1,25,0,21,1,25,0,22,0,25,0,23,1,25,0,24,1,
      25,0,25,1,25,0,26,0,26,0,0,0,26,0,1,0,26,0,2,0,26,0,3,0,26,0,4,0,26,0,5,0,26,0,6,0,26,0,7,0,26,0,8,0,26,0,9,0,26,0,10,0,26,0,11,0,26,0,12,0,26,0,13,0,26,0,14,0,26,0,15,0,26,0,16,0,26,0,17,0,26,0,18,0,26,0,19,0,26,0,20,0,26,0,21,0,26,0,22,0,26,0,23,0,26,0,24,0,26,0,25,0,26,0,26,0,0,1,5,19,0,1,6,19,0,1,7,19,0,1,8,19,0,1,18,19,0,1,19,19,0,1,20,19,0,1,21,19,1,1,1,20,1,1,2,21,1,1,3,21,1,1,4,22,1,1,5,23,1,1,6,23,1,1,7,23,1,1,8,23,1,1,9,24,1,1,10,21,1,1,11,25,1,1,12,3,1,1,13,3,1,1,14,3,1,1,15,26,1,1,16,21,1,1,17,22,1,1,18,23,1,1,19,23,1,1,20,23,1,1,21,23,1,1,22,24,1,1,23,21,1,1,24,21,1,1,25,27,2,1,1,28,2,1,2,4,2,1,3,4,2,1,4,4,2,1,5,4,2,1,6,4,2,1,7,4,2,1,8,4,2,1,9,4,2,1,10,4,2,1,11,4,2,1,12,4,2,1,13,4,2,1,14,4,2,1,15,4,2,1,16,4,2,1,17,4,2,1,18,4,2,1,19,4,2,1,20,4,2,1,21,4,2,1,22,4,2,1,23,4,2,1,24,4,2,1,25,29,3,1,1,28,3,1,2,4,3,1,3,4,3,1,4,4,3,1,5,4,3,1,6,4,3,1,7,4,3,1,8,4,3,1,9,4,3,1,10,4,3,1,11,4,3,1,12,4,3,1,13,4,
      3,1,14,4,3,1,15,4,3,1,16,4,3,1,17,4,3,1,18,4,3,1,19,4,3,1,20,4,3,1,21,4,3,1,22,4,3,1,23,4,3,1,24,4,3,1,25,29,4,1,1,22,4,1,2,4,4,1,3,4,4,1,4,5,4,1,5,6,4,1,6,6,4,1,7,6,4,1,8,6,4,1,9,5,4,1,10,6,4,1,11,5,4,1,12,4,4,1,13,4,4,1,14,4,4,1,15,5,4,1,16,6,4,1,17,5,4,1,18,6,4,1,19,6,4,1,20,6,4,1,21,6,4,1,22,5,4,1,23,4,4,1,24,4,4,1,25,24,5,1,0,30,5,1,1,23,5,1,2,4,5,1,3,4,5,1,4,6,5,1,5,4,5,1,6,4,5,1,7,138,5,1,8,139,5,1,9,138,5,1,10,138,5,1,11,138,5,1,12,4,5,1,13,4,5,1,14,4,5,1,15,6,5,1,16,139,5,1,17,138,5,1,18,138,5,1,19,138,5,1,20,139,5,1,21,138,5,1,22,6,5,1,23,4,5,1,24,4,5,1,25,23,5,1,26,31,6,1,0,30,6,1,1,23,6,1,2,4,6,1,3,4,6,1,4,6,6,1,5,4,6,1,6,138,6,1,7,138,6,1,8,139,6,1,9,138,6,1,10,138,6,1,11,138,6,1,12,139,6,1,13,138,6,1,14,138,6,1,15,5,6,1,16,139,6,1,17,138,6,1,18,138,6,1,19,138,6,1,20,139,6,1,21,138,6,1,22,6,6,1,23,4,6,1,24,4,6,1,25,23,6,1,26,31,7,1,0,30,7,1,1,23,7,1,2,4,7,1,3,4,7,1,4,6,7,1,5,138,7,1,6,138,7,1,7,138,7,1,8,139,
      7,1,9,138,7,1,10,138,7,1,11,138,7,1,12,139,7,1,13,138,7,1,14,138,7,1,15,4,7,1,16,139,7,1,17,138,7,1,18,138,7,1,19,138,7,1,20,139,7,1,21,138,7,1,22,6,7,1,23,4,7,1,24,4,7,1,25,23,7,1,26,31,8,1,0,30,8,1,1,23,8,1,2,4,8,1,3,4,8,1,4,6,8,1,5,139,8,1,6,139,8,1,7,139,8,1,8,139,8,1,9,139,8,1,10,139,8,1,11,139,8,1,12,139,8,1,13,139,8,1,14,139,8,1,15,4,8,1,16,139,8,1,17,139,8,1,18,139,8,1,19,139,8,1,20,139,8,1,21,4,8,1,22,6,8,1,23,4,8,1,24,4,8,1,25,23,8,1,26,31,9,1,1,32,9,1,2,4,9,1,3,4,9,1,4,5,9,1,5,138,9,1,6,138,9,1,7,138,9,1,8,139,9,1,9,138,9,1,10,138,9,1,11,138,9,1,12,139,9,1,13,138,9,1,14,138,9,1,15,5,9,1,16,139,9,1,17,138,9,1,18,138,9,1,19,138,9,1,20,139,9,1,21,138,9,1,22,5,9,1,23,4,9,1,24,4,9,1,25,33,10,1,1,28,10,1,2,4,10,1,3,4,10,1,4,6,10,1,5,138,10,1,6,138,10,1,7,138,10,1,8,139,10,1,9,138,10,1,10,138,10,1,11,138,10,1,12,139,10,1,13,138,10,1,14,138,10,1,15,6,10,1,16,139,10,1,17,138,10,1,18,138,10,1,19,138,10,1,20,139,10,1,21,138,10,1,22,6,10,1,23,4,10,1,24,4,10,1,25,29,11,1,0,20,11,1,1,34,11,1,2,4,11,1,3,4,11,1,4,5,
      11,1,5,138,11,1,6,138,11,1,7,138,11,1,8,139,11,1,9,138,11,1,10,138,11,1,11,138,11,1,12,139,11,1,13,138,11,1,14,138,11,1,15,5,11,1,16,139,11,1,17,138,11,1,18,138,11,1,19,138,11,1,20,139,11,1,21,138,11,1,22,5,11,1,23,4,11,1,24,4,11,1,25,35,12,1,0,28,12,1,1,4,12,1,2,4,12,1,3,4,12,1,4,4,12,1,5,139,12,1,6,139,12,1,7,139,12,1,8,139,12,1,9,139,12,1,10,139,12,1,11,139,12,1,12,139,12,1,13,139,12,1,14,139,12,1,15,4,12,1,16,6,12,1,17,6,12,1,18,139,12,1,19,139,12,1,20,139,12,1,21,139,12,1,22,4,12,1,23,4,12,1,24,4,12,1,25,3,13,1,0,28,13,1,1,4,13,1,2,4,13,1,3,4,13,1,4,4,13,1,5,138,13,1,6,138,13,1,7,138,13,1,8,139,13,1,9,138,13,1,10,138,13,1,11,138,13,1,12,139,13,1,13,138,13,1,14,138,13,1,15,138,13,1,16,139,13,1,17,138,13,1,18,5,13,1,19,6,13,1,20,6,13,1,21,5,13,1,22,6,13,1,23,4,13,1,24,4,13,1,25,3,14,1,0,28,14,1,1,4,14,1,2,4,14,1,3,4,14,1,4,4,14,1,5,138,14,1,6,138,14,1,7,138,14,1,8,139,14,1,9,138,14,1,10,138,14,1,11,138,14,1,12,139,14,1,13,138,14,1,14,138,14,1,15,4,14,1,16,6,14,1,17,6,14,1,18,138,14,1,19,138,14,1,20,139,14,1,21,138,14,1,22,4,14,1,23,4,14,1,24,4,14,1,25,3,15,1,0,36,
      15,1,1,37,15,1,2,4,15,1,3,4,15,1,4,5,15,1,5,138,15,1,6,138,15,1,7,138,15,1,8,139,15,1,9,138,15,1,10,138,15,1,11,138,15,1,12,139,15,1,13,138,15,1,14,138,15,1,15,5,15,1,16,139,15,1,17,138,15,1,18,138,15,1,19,138,15,1,20,139,15,1,21,138,15,1,22,5,15,1,23,4,15,1,24,4,15,1,25,38,16,1,1,28,16,1,2,4,16,1,3,4,16,1,4,6,16,1,5,139,16,1,6,139,16,1,7,139,16,1,8,139,16,1,9,139,16,1,10,139,16,1,11,139,16,1,12,139,16,1,13,139,16,1,14,139,16,1,15,6,16,1,16,139,16,1,17,139,16,1,18,139,16,1,19,139,16,1,20,139,16,1,21,139,16,1,22,6,16,1,23,4,16,1,24,4,16,1,25,29,17,1,1,22,17,1,2,4,17,1,3,4,17,1,4,5,17,1,5,138,17,1,6,138,17,1,7,138,17,1,8,139,17,1,9,138,17,1,10,138,17,1,11,138,17,1,12,139,17,1,13,138,17,1,14,138,17,1,15,5,17,1,16,139,17,1,17,138,17,1,18,138,17,1,19,138,17,1,20,139,17,1,21,138,17,1,22,5,17,1,23,4,17,1,24,4,17,1,25,24,18,1,0,30,18,1,1,23,18,1,2,4,18,1,3,4,18,1,4,6,18,1,5,138,18,1,6,138,18,1,7,138,18,1,8,139,18,1,9,138,18,1,10,138,18,1,11,138,18,1,12,139,18,1,13,138,18,1,14,138,18,1,15,4,18,1,16,139,18,1,17,138,18,1,18,138,18,1,19,138,18,1,20,139,18,1,21,4,18,1,22,6,18,1,23,4,18,1,24,4,
      18,1,25,23,18,1,26,31,19,1,0,30,19,1,1,23,19,1,2,4,19,1,3,4,19,1,4,6,19,1,5,138,19,1,6,138,19,1,7,138,19,1,8,139,19,1,9,138,19,1,10,138,19,1,11,138,19,1,12,139,19,1,13,138,19,1,14,138,19,1,15,4,19,1,16,139,19,1,17,138,19,1,18,138,19,1,19,138,19,1,20,139,19,1,21,138,19,1,22,6,19,1,23,4,19,1,24,4,19,1,25,23,19,1,26,31,20,1,0,30,20,1,1,23,20,1,2,4,20,1,3,4,20,1,4,6,20,1,5,4,20,1,6,139,20,1,7,139,20,1,8,139,20,1,9,139,20,1,10,139,20,1,11,139,20,1,12,139,20,1,13,139,20,1,14,139,20,1,15,5,20,1,16,139,20,1,17,139,20,1,18,139,20,1,19,139,20,1,20,139,20,1,21,139,20,1,22,6,20,1,23,4,20,1,24,4,20,1,25,23,20,1,26,31,21,1,0,30,21,1,1,23,21,1,2,4,21,1,3,4,21,1,4,6,21,1,5,4,21,1,6,4,21,1,7,138,21,1,8,139,21,1,9,138,21,1,10,138,21,1,11,138,21,1,12,4,21,1,13,4,21,1,14,4,21,1,15,6,21,1,16,139,21,1,17,138,21,1,18,138,21,1,19,138,21,1,20,139,21,1,21,138,21,1,22,6,21,1,23,4,21,1,24,4,21,1,25,23,21,1,26,31,22,1,1,32,22,1,2,4,22,1,3,4,22,1,4,5,22,1,5,6,22,1,6,6,22,1,7,6,22,1,8,6,22,1,9,5,22,1,10,6,22,1,11,5,22,1,12,4,22,1,13,4,22,1,14,4,22,1,15,5,22,1,16,6,22,1,17,5,
      22,1,18,6,22,1,19,6,22,1,20,6,22,1,21,6,22,1,22,5,22,1,23,4,22,1,24,4,22,1,25,33,23,1,1,28,23,1,2,4,23,1,3,4,23,1,4,4,23,1,5,4,23,1,6,4,23,1,7,4,23,1,8,4,23,1,9,4,23,1,10,4,23,1,11,4,23,1,12,4,23,1,13,4,23,1,14,4,23,1,15,4,23,1,16,4,23,1,17,4,23,1,18,4,23,1,19,4,23,1,20,4,23,1,21,4,23,1,22,4,23,1,23,4,23,1,24,4,23,1,25,29,24,1,1,28,24,1,2,4,24,1,3,4,24,1,4,4,24,1,5,4,24,1,6,4,24,1,7,4,24,1,8,4,24,1,9,4,24,1,10,4,24,1,11,4,24,1,12,4,24,1,13,4,24,1,14,4,24,1,15,4,24,1,16,4,24,1,17,4,24,1,18,4,24,1,19,4,24,1,20,4,24,1,21,4,24,1,22,4,24,1,23,4,24,1,24,4,24,1,25,29,24,1,26,39,25,1,0,40,25,1,1,41,25,1,2,42,25,1,3,42,25,1,4,32,25,1,5,23,25,1,6,23,25,1,7,23,25,1,8,23,25,1,9,33,25,1,10,42,25,1,11,37,25,1,12,3,25,1,13,3,25,1,14,3,25,1,15,43,25,1,16,42,25,1,17,32,25,1,18,23,25,1,19,23,25,1,20,23,25,1,21,23,25,1,22,33,25,1,23,42,25,1,24,42,25,1,25,44,26,1,5,45,26,1,6,45,26,1,7,45,26,1,8,45,26,1,18,45,26,1,19,45,26,1,20,45,26,1,21,45,1,2,11,46,1,2,12,47,1,2,13,47,1,2,14,47,1,2,15,48,2,2,4,49,2,2,5,46,
      2,2,6,47,2,2,7,47,2,2,8,48,2,2,11,19,2,2,15,19,2,2,18,46,2,2,19,47,2,2,20,47,2,2,21,48,2,2,22,49,3,2,3,7,3,2,10,7,3,2,11,0,3,2,12,24,3,2,13,19,3,2,14,22,3,2,15,0,3,2,16,7,3,2,23,7,4,2,4,5,4,2,5,6,4,2,6,6,4,2,7,6,4,2,8,6,4,2,9,5,4,2,10,6,4,2,11,5,4,2,12,0,4,2,13,0,4,2,14,0,4,2,15,5,4,2,16,6,4,2,17,5,4,2,18,6,4,2,19,6,4,2,20,6,4,2,21,6,4,2,22,5,4,2,24,49,5,2,2,50,5,2,4,6,5,2,5,5,5,2,6,31,5,2,7,145,5,2,8,144,5,2,9,17,5,2,10,17,5,2,11,17,5,2,12,45,5,2,13,45,5,2,14,45,5,2,15,51,5,2,18,144,5,2,19,144,5,2,20,144,5,2,22,6,5,2,24,50,6,2,2,52,6,2,4,6,6,2,5,45,6,2,6,146,6,2,8,147,6,2,15,5,6,2,22,6,6,2,24,52,7,2,2,52,7,2,4,6,7,2,15,53,7,2,22,6,7,2,24,52,8,2,2,54,8,2,4,6,8,2,15,55,8,2,21,56,8,2,22,6,8,2,24,54,9,2,2,49,9,2,4,5,9,2,15,5,9,2,22,5,10,2,3,7,10,2,4,6,10,2,9,141,10,2,15,51,10,2,20,148,10,2,22,6,10,2,23,7,11,2,4,5,11,2,8,140,11,2,9,140,11,2,10,140,11,2,15,5,11,2,18,141,11,2,22,5,11,2,23,0,11,2,24,31,11,2,25,50,12,2,4,30,12,2,7,141,12,2,8,140,
      12,2,9,140,12,2,10,140,12,2,11,141,12,2,15,51,12,2,16,6,12,2,17,6,12,2,18,140,12,2,19,140,12,2,22,0,12,2,23,33,12,2,25,52,13,2,4,55,13,2,8,140,13,2,9,140,13,2,10,140,13,2,16,141,13,2,17,140,13,2,18,5,13,2,19,6,13,2,20,6,13,2,21,5,13,2,22,6,13,2,23,31,13,2,25,52,14,2,4,30,14,2,7,141,14,2,8,140,14,2,9,140,14,2,10,140,14,2,11,141,14,2,15,51,14,2,16,6,14,2,17,6,14,2,18,140,14,2,19,140,14,2,22,0,14,2,23,24,14,2,25,52,15,2,4,5,15,2,8,140,15,2,9,140,15,2,10,140,15,2,15,5,15,2,16,6,15,2,18,141,15,2,22,5,15,2,23,0,15,2,24,31,15,2,25,54,16,2,3,7,16,2,4,6,16,2,9,141,16,2,15,51,16,2,22,6,16,2,23,7,17,2,2,49,17,2,4,5,17,2,15,5,17,2,20,149,17,2,22,5,18,2,2,50,18,2,4,6,18,2,15,53,18,2,21,56,18,2,22,6,18,2,24,50,19,2,2,52,19,2,4,6,19,2,15,55,19,2,22,6,19,2,24,52,20,2,2,52,20,2,4,6,20,2,5,19,20,2,15,5,20,2,22,6,20,2,24,52,21,2,2,54,21,2,4,6,21,2,5,5,21,2,6,31,21,2,7,144,21,2,8,144,21,2,9,144,21,2,10,144,21,2,11,144,21,2,12,19,21,2,13,19,21,2,14,19,21,2,15,51,21,2,18,144,21,2,19,144,21,2,20,144,21,2,22,6,21,2,24,54,22,2,4,5,22,2,5,6,22,2,6,6,22,2,7,6,22,2,8,6,
      22,2,9,5,22,2,10,6,22,2,11,5,22,2,12,0,22,2,13,0,22,2,14,0,22,2,15,5,22,2,16,6,22,2,17,5,22,2,18,6,22,2,19,6,22,2,20,6,22,2,21,6,22,2,22,5,22,2,24,49,23,2,3,7,23,2,10,7,23,2,11,0,23,2,12,33,23,2,13,45,23,2,14,32,23,2,15,0,23,2,16,7,23,2,23,7,24,2,5,46,24,2,6,47,24,2,7,47,24,2,8,48,24,2,9,49,24,2,11,45,24,2,15,45,24,2,17,49,24,2,18,46,24,2,19,47,24,2,20,47,24,2,21,48,25,2,11,46,25,2,12,47,25,2,13,47,25,2,14,47,25,2,15,48,2,3,4,57,2,3,22,57,3,3,3,58,3,3,10,59,3,3,16,59,3,3,23,58,4,3,4,5,4,3,5,8,4,3,8,8,4,3,9,5,4,3,10,8,4,3,11,5,4,3,15,5,4,3,16,8,4,3,17,5,4,3,18,8,4,3,21,8,4,3,22,5,4,3,24,57,5,3,4,8,5,3,6,45,5,3,7,45,5,3,9,142,5,3,11,143,5,3,12,45,5,3,13,45,5,3,14,45,5,3,15,51,5,3,19,45,5,3,20,45,5,3,22,8,6,3,5,31,6,3,15,5,6,3,21,30,7,3,5,31,7,3,15,60,7,3,21,30,8,3,4,8,8,3,15,61,8,3,21,56,8,3,22,8,9,3,2,57,9,3,4,5,9,3,15,5,9,3,22,5,10,3,3,62,10,3,4,8,10,3,15,51,10,3,22,8,10,3,23,63,11,3,4,5,11,3,15,5,11,3,22,5,12,3,4,30,12,3,15,64,12,3,16,6,12,3,17,6,12,3,21,30,13,3,4,61,
      13,3,18,5,13,3,19,6,13,3,20,6,13,3,21,5,13,3,22,6,14,3,4,30,14,3,15,64,14,3,16,6,14,3,17,6,14,3,21,30,15,3,4,5,15,3,15,5,15,3,16,65,15,3,22,5,16,3,3,62,16,3,4,8,16,3,15,51,16,3,22,8,16,3,23,63,17,3,2,57,17,3,4,5,17,3,15,5,17,3,22,5,18,3,4,8,18,3,15,60,18,3,21,56,18,3,22,8,19,3,5,31,19,3,15,61,19,3,21,30,20,3,5,31,20,3,15,5,20,3,21,30,21,3,4,8,21,3,6,19,21,3,7,19,21,3,12,19,21,3,13,19,21,3,14,19,21,3,15,51,21,3,19,19,21,3,20,19,21,3,22,8,22,3,4,5,22,3,5,8,22,3,8,8,22,3,9,5,22,3,10,8,22,3,11,5,22,3,15,5,22,3,16,8,22,3,17,5,22,3,18,8,22,3,21,8,22,3,22,5,22,3,24,57,23,3,3,58,23,3,10,66,23,3,16,66,23,3,23,58,24,3,9,57,24,3,17,57,2,4,4,57,2,4,22,57,3,4,3,58,3,4,10,59,3,4,11,67,3,4,15,67,3,4,16,59,3,4,23,58,4,4,4,5,4,4,5,8,4,4,8,8,4,4,9,5,4,4,10,8,4,4,11,5,4,4,15,5,4,4,16,8,4,4,17,5,4,4,18,8,4,4,21,8,4,4,22,5,4,4,24,57,5,4,4,8,5,4,5,9,5,4,6,45,5,4,7,45,5,4,12,45,5,4,13,45,5,4,14,45,5,4,15,51,5,4,19,45,5,4,20,45,5,4,22,8,6,4,5,31,6,4,15,5,6,4,21,30,7,4,5,31,7,4,15,30,7,4,21,30,
      8,4,4,8,8,4,15,30,8,4,21,56,8,4,22,8,9,4,2,57,9,4,4,5,9,4,15,5,9,4,22,5,10,4,3,62,10,4,4,8,10,4,15,51,10,4,22,8,10,4,23,63,11,4,3,67,11,4,4,5,11,4,15,5,11,4,16,67,11,4,22,5,11,4,23,67,12,4,4,30,12,4,16,6,12,4,17,6,12,4,21,30,13,4,4,30,13,4,18,5,13,4,19,6,13,4,20,6,13,4,21,5,13,4,22,6,14,4,4,30,14,4,16,6,14,4,17,6,14,4,21,30,15,4,3,67,15,4,4,5,15,4,15,5,15,4,16,68,15,4,22,5,15,4,23,67,16,4,3,62,16,4,4,8,16,4,15,51,16,4,22,8,16,4,23,63,17,4,2,57,17,4,4,5,17,4,15,5,17,4,22,5,18,4,4,8,18,4,15,30,18,4,21,56,18,4,22,8,19,4,5,31,19,4,15,30,19,4,21,30,20,4,5,31,20,4,15,5,20,4,21,30,21,4,4,8,21,4,5,9,21,4,6,19,21,4,7,19,21,4,12,19,21,4,13,19,21,4,14,19,21,4,15,51,21,4,19,19,21,4,20,19,21,4,21,65,21,4,22,8,22,4,4,5,22,4,5,8,22,4,8,8,22,4,9,5,22,4,10,8,22,4,11,5,22,4,15,5,22,4,16,8,22,4,17,5,22,4,18,8,22,4,21,8,22,4,22,5,22,4,24,57,23,4,3,58,23,4,10,66,23,4,11,67,23,4,15,67,23,4,16,66,23,4,23,58,24,4,9,57,24,4,17,57,2,5,4,57,2,5,22,57,3,5,3,58,3,5,10,59,3,5,11,50,3,5,15,50,3,5,16,59,3,5,23,58,4,5,4,5,
      4,5,5,8,4,5,6,69,4,5,7,69,4,5,8,8,4,5,9,5,4,5,10,8,4,5,11,5,4,5,12,69,4,5,13,69,4,5,14,69,4,5,15,5,4,5,16,8,4,5,17,5,4,5,18,8,4,5,19,69,4,5,20,69,4,5,21,8,4,5,22,5,4,5,24,57,5,5,4,8,5,5,5,70,5,5,6,71,5,5,7,71,5,5,8,71,5,5,9,72,5,5,10,71,5,5,11,72,5,5,12,71,5,5,13,71,5,5,14,71,5,5,15,51,5,5,16,67,5,5,22,8,6,5,4,64,6,5,5,70,6,5,15,5,6,5,22,73,7,5,4,64,7,5,5,70,7,5,15,64,7,5,22,73,8,5,4,8,8,5,5,70,8,5,15,64,8,5,21,56,8,5,22,8,9,5,2,57,9,5,4,5,9,5,5,73,9,5,15,5,9,5,16,65,9,5,17,65,9,5,18,65,9,5,19,65,9,5,20,65,9,5,21,65,9,5,22,5,10,5,3,62,10,5,4,8,10,5,5,70,10,5,15,51,10,5,16,65,10,5,17,65,10,5,18,65,10,5,19,65,10,5,20,65,10,5,21,65,10,5,22,8,10,5,23,63,11,5,3,46,11,5,4,5,11,5,5,73,11,5,15,5,11,5,16,10,11,5,17,65,11,5,18,65,11,5,19,65,11,5,20,65,11,5,21,65,11,5,22,5,11,5,23,48,12,5,4,64,12,5,5,70,12,5,15,67,12,5,16,6,12,5,17,6,12,5,18,65,12,5,19,65,12,5,20,65,12,5,21,65,12,5,22,73,13,5,4,64,13,5,5,70,13,5,18,5,13,5,19,6,13,5,20,6,13,5,21,5,13,5,22,6,14,5,4,64,14,5,5,70,
      14,5,15,67,14,5,16,6,14,5,17,6,14,5,18,65,14,5,19,65,14,5,20,65,14,5,21,65,14,5,22,73,15,5,3,46,15,5,4,5,15,5,5,73,15,5,15,5,15,5,16,65,15,5,17,65,15,5,18,65,15,5,19,65,15,5,20,65,15,5,21,65,15,5,22,5,15,5,23,48,16,5,3,62,16,5,4,8,16,5,5,70,16,5,15,51,16,5,17,65,16,5,18,65,16,5,19,65,16,5,20,65,16,5,21,65,16,5,22,8,16,5,23,63,17,5,2,57,17,5,4,5,17,5,5,73,17,5,15,5,17,5,16,65,17,5,17,65,17,5,18,65,17,5,19,65,17,5,20,65,17,5,21,65,17,5,22,5,18,5,4,8,18,5,5,70,18,5,15,64,18,5,21,56,18,5,22,8,19,5,4,64,19,5,5,70,19,5,15,64,19,5,22,73,20,5,4,64,20,5,5,70,20,5,15,5,20,5,16,67,20,5,22,73,21,5,4,8,21,5,5,74,21,5,6,74,21,5,7,74,21,5,8,74,21,5,9,69,21,5,10,74,21,5,11,69,21,5,12,74,21,5,13,74,21,5,14,74,21,5,15,51,21,5,21,68,21,5,22,8,22,5,4,5,22,5,5,8,22,5,6,72,22,5,7,72,22,5,8,8,22,5,9,5,22,5,10,8,22,5,11,5,22,5,12,72,22,5,13,72,22,5,14,72,22,5,15,5,22,5,16,8,22,5,17,5,22,5,18,8,22,5,19,72,22,5,20,72,22,5,21,8,22,5,22,5,22,5,24,57,23,5,3,58,23,5,10,66,23,5,11,54,23,5,15,54,23,5,16,66,23,5,23,58,24,5,9,57,24,5,17,57,1,6,3,67,1,6,23,67,
      2,6,4,57,2,6,22,57,3,6,1,67,3,6,3,58,3,6,4,69,3,6,5,75,3,6,6,75,3,6,7,75,3,6,8,75,3,6,9,69,3,6,10,59,3,6,11,69,3,6,12,75,3,6,13,75,3,6,14,75,3,6,15,69,3,6,16,59,3,6,17,69,3,6,18,75,3,6,19,75,3,6,20,75,3,6,21,75,3,6,22,69,3,6,23,58,3,6,25,67,4,6,3,64,4,6,4,5,4,6,5,8,4,6,6,8,4,6,7,8,4,6,8,8,4,6,9,5,4,6,10,8,4,6,11,5,4,6,12,8,4,6,13,8,4,6,14,8,4,6,15,5,4,6,16,8,4,6,17,5,4,6,18,8,4,6,19,8,4,6,20,8,4,6,21,8,4,6,22,5,4,6,23,73,4,6,24,57,5,6,3,76,5,6,4,8,5,6,5,68,5,6,9,54,5,6,10,68,5,6,11,54,5,6,15,51,5,6,16,77,5,6,22,8,5,6,23,78,6,6,3,76,6,6,4,8,6,6,5,9,6,6,15,5,6,6,22,8,6,6,23,78,7,6,3,76,7,6,4,8,7,6,15,68,7,6,16,31,7,6,22,8,7,6,23,78,8,6,3,76,8,6,4,8,8,6,16,31,8,6,22,8,8,6,23,78,9,6,2,57,9,6,3,64,9,6,4,5,9,6,5,48,9,6,10,67,9,6,15,5,9,6,16,47,9,6,17,47,9,6,18,47,9,6,19,47,9,6,20,48,9,6,22,5,9,6,23,73,10,6,3,62,10,6,4,8,10,6,5,68,10,6,15,51,10,6,22,8,10,6,23,63,11,6,3,64,11,6,4,5,11,6,5,48,11,6,15,5,11,6,22,5,11,6,23,73,12,6,3,76,
      12,6,4,8,12,6,15,79,12,6,16,6,12,6,17,6,12,6,18,140,12,6,19,140,12,6,22,8,12,6,23,78,13,6,2,137,13,6,3,76,13,6,4,8,13,6,8,67,13,6,9,67,13,6,11,67,13,6,12,67,13,6,18,5,13,6,19,6,13,6,20,6,13,6,21,5,13,6,22,6,13,6,23,78,14,6,3,76,14,6,4,8,14,6,15,80,14,6,16,6,14,6,17,6,14,6,18,140,14,6,19,140,14,6,22,8,14,6,23,78,15,6,3,64,15,6,4,5,15,6,5,48,15,6,15,5,15,6,16,6,15,6,22,5,15,6,23,73,16,6,3,62,16,6,4,8,16,6,5,68,16,6,15,51,16,6,16,150,16,6,22,8,16,6,23,63,17,6,2,57,17,6,3,64,17,6,4,5,17,6,5,48,17,6,10,67,17,6,15,5,17,6,16,47,17,6,17,47,17,6,18,47,17,6,19,47,17,6,20,48,17,6,22,5,17,6,23,73,18,6,3,76,18,6,4,8,18,6,16,31,18,6,22,8,18,6,23,78,19,6,3,76,19,6,4,8,19,6,15,68,19,6,16,31,19,6,22,8,19,6,23,78,20,6,3,76,20,6,4,8,20,6,15,5,20,6,16,81,20,6,22,8,20,6,23,78,21,6,3,76,21,6,4,8,21,6,5,68,21,6,9,50,21,6,10,68,21,6,11,50,21,6,14,9,21,6,15,51,21,6,22,8,21,6,23,78,22,6,3,64,22,6,4,5,22,6,5,8,22,6,6,8,22,6,7,8,22,6,8,8,22,6,9,5,22,6,10,8,22,6,11,5,22,6,12,8,22,6,13,8,22,6,14,8,22,6,15,5,22,6,16,8,22,6,17,5,22,6,18,8,
      22,6,19,8,22,6,20,8,22,6,21,8,22,6,22,5,22,6,23,73,22,6,24,57,23,6,1,67,23,6,3,58,23,6,4,72,23,6,5,82,23,6,6,82,23,6,7,82,23,6,8,82,23,6,9,72,23,6,10,66,23,6,11,72,23,6,12,82,23,6,13,82,23,6,14,82,23,6,15,72,23,6,16,66,23,6,17,72,23,6,18,82,23,6,19,82,23,6,20,82,23,6,21,82,23,6,22,72,23,6,23,58,23,6,25,67,24,6,9,57,24,6,17,57,25,6,3,67,25,6,23,67,0,7,11,83,0,7,15,83,1,7,3,81,1,7,9,83,1,7,11,11,1,7,15,11,1,7,17,83,1,7,23,81,2,7,3,64,2,7,4,11,2,7,5,73,2,7,6,73,2,7,7,73,2,7,8,73,2,7,9,11,2,7,10,73,2,7,11,11,2,7,12,73,2,7,13,12,2,7,14,64,2,7,15,11,2,7,16,64,2,7,17,11,2,7,18,64,2,7,19,64,2,7,20,64,2,7,21,64,2,7,22,11,2,7,23,73,3,7,1,81,3,7,2,69,3,7,3,7,3,7,4,11,3,7,5,73,3,7,6,73,3,7,7,73,3,7,8,73,3,7,9,11,3,7,10,7,3,7,11,11,3,7,12,73,3,7,13,12,3,7,14,64,3,7,15,11,3,7,16,7,3,7,17,11,3,7,18,64,3,7,19,64,3,7,20,64,3,7,21,64,3,7,22,11,3,7,23,7,3,7,24,69,3,7,25,81,4,7,2,13,4,7,3,13,4,7,4,5,4,7,5,13,4,7,6,13,4,7,7,13,4,7,8,13,4,7,9,5,4,7,10,13,4,7,11,5,4,7,12,13,4,7,13,13,4,7,14,13,
      4,7,15,5,4,7,16,13,4,7,17,5,4,7,18,13,4,7,19,13,4,7,20,13,4,7,21,13,4,7,22,5,4,7,23,13,4,7,24,13,5,7,2,72,5,7,3,72,5,7,4,11,5,7,5,65,5,7,6,65,5,7,7,65,5,7,8,65,5,7,9,72,5,7,10,65,5,7,11,72,5,7,12,65,5,7,13,65,5,7,14,65,5,7,15,11,5,7,22,11,5,7,23,72,5,7,24,72,6,7,2,72,6,7,3,72,6,7,4,11,6,7,5,65,6,7,15,5,6,7,22,11,6,7,23,72,6,7,24,72,7,7,2,72,7,7,3,72,7,7,4,11,7,7,5,65,7,7,15,11,7,7,22,11,7,7,23,72,7,7,24,72,8,7,2,72,8,7,3,72,8,7,4,11,8,7,5,65,8,7,15,11,8,7,22,11,8,7,23,72,8,7,24,72,9,7,1,84,9,7,2,13,9,7,3,13,9,7,4,5,9,7,5,73,9,7,10,81,9,7,15,5,9,7,22,5,9,7,23,13,9,7,24,13,9,7,25,85,10,7,2,72,10,7,3,7,10,7,4,11,10,7,5,65,10,7,15,51,10,7,22,11,10,7,23,7,10,7,24,72,11,7,0,84,11,7,1,13,11,7,2,13,11,7,3,13,11,7,4,5,11,7,5,73,11,7,15,5,11,7,22,5,11,7,23,13,11,7,24,13,11,7,25,13,11,7,26,85,12,7,2,72,12,7,3,72,12,7,4,11,12,7,5,65,12,7,10,67,12,7,15,72,12,7,16,6,12,7,17,6,12,7,22,11,12,7,23,72,12,7,24,72,13,7,2,12,13,7,3,12,13,7,4,11,13,7,5,65,13,7,8,81,13,7,9,81,13,7,11,81,
      13,7,12,81,13,7,15,86,13,7,18,5,13,7,19,6,13,7,20,6,13,7,21,5,13,7,22,11,13,7,23,12,13,7,24,12,14,7,2,69,14,7,3,69,14,7,4,11,14,7,5,65,14,7,10,67,14,7,15,69,14,7,16,6,14,7,17,6,14,7,22,11,14,7,23,69,14,7,24,69,15,7,0,84,15,7,1,13,15,7,2,13,15,7,3,13,15,7,4,5,15,7,5,73,15,7,15,5,15,7,16,6,15,7,22,5,15,7,23,13,15,7,24,13,15,7,25,13,15,7,26,85,16,7,2,69,16,7,3,7,16,7,4,11,16,7,5,65,16,7,15,51,16,7,16,150,16,7,22,11,16,7,23,7,16,7,24,69,17,7,1,84,17,7,2,13,17,7,3,13,17,7,4,5,17,7,5,73,17,7,10,81,17,7,15,5,17,7,22,5,17,7,23,13,17,7,24,13,17,7,25,85,18,7,2,69,18,7,3,69,18,7,4,11,18,7,5,65,18,7,15,11,18,7,22,11,18,7,23,69,18,7,24,69,19,7,2,69,19,7,3,69,19,7,4,11,19,7,5,65,19,7,15,11,19,7,22,11,19,7,23,69,19,7,24,69,20,7,2,69,20,7,3,69,20,7,4,11,20,7,5,65,20,7,6,9,20,7,14,14,20,7,15,5,20,7,16,81,20,7,22,11,20,7,23,69,20,7,24,69,21,7,2,69,21,7,3,69,21,7,4,11,21,7,5,65,21,7,6,65,21,7,7,65,21,7,8,65,21,7,9,69,21,7,10,65,21,7,11,69,21,7,12,65,21,7,13,65,21,7,14,65,21,7,15,11,21,7,22,11,21,7,23,69,21,7,24,69,22,7,2,13,22,7,3,13,22,7,4,5,
      22,7,5,13,22,7,6,13,22,7,7,13,22,7,8,13,22,7,9,5,22,7,10,13,22,7,11,5,22,7,12,13,22,7,13,13,22,7,14,13,22,7,15,5,22,7,16,13,22,7,17,5,22,7,18,13,22,7,19,13,22,7,20,13,22,7,21,13,22,7,22,5,22,7,23,13,22,7,24,13,23,7,1,81,23,7,2,72,23,7,3,7,23,7,4,11,23,7,5,73,23,7,6,73,23,7,7,73,23,7,8,73,23,7,9,11,23,7,10,7,23,7,11,11,23,7,12,73,23,7,13,12,23,7,14,64,23,7,15,11,23,7,16,7,23,7,17,11,23,7,18,64,23,7,19,64,23,7,20,64,23,7,21,64,23,7,22,11,23,7,23,7,23,7,24,72,23,7,25,81,24,7,3,64,24,7,4,11,24,7,5,73,24,7,6,73,24,7,7,73,24,7,8,73,24,7,9,11,24,7,10,73,24,7,11,11,24,7,12,73,24,7,13,12,24,7,14,64,24,7,15,11,24,7,16,64,24,7,17,11,24,7,18,64,24,7,19,64,24,7,20,64,24,7,21,64,24,7,22,11,24,7,23,73,25,7,3,81,25,7,9,87,25,7,11,11,25,7,15,11,25,7,17,87,25,7,23,81,26,7,11,87,26,7,15,87,1,8,2,88,1,8,3,7,1,8,4,89,1,8,5,89,1,8,6,89,1,8,7,89,1,8,8,89,1,8,9,89,1,8,10,89,1,8,11,7,1,8,12,88,1,8,14,88,1,8,15,7,1,8,16,89,1,8,17,89,1,8,18,89,1,8,19,89,1,8,20,89,1,8,21,89,1,8,22,89,1,8,23,7,1,8,24,88,2,8,1,88,2,8,2,12,2,8,3,90,2,8,4,91,
      2,8,5,91,2,8,6,91,2,8,7,91,2,8,8,91,2,8,9,91,2,8,10,91,2,8,11,92,2,8,12,9,2,8,14,9,2,8,15,90,2,8,16,91,2,8,17,91,2,8,18,91,2,8,19,91,2,8,20,91,2,8,21,91,2,8,22,91,2,8,23,91,2,8,24,12,2,8,25,88,3,8,1,7,3,8,2,93,3,8,3,15,3,8,12,8,3,8,13,47,3,8,14,8,3,8,23,15,3,8,24,94,3,8,25,7,4,8,1,89,4,8,2,95,4,8,4,5,4,8,5,8,4,8,6,8,4,8,7,8,4,8,8,8,4,8,9,5,4,8,10,8,4,8,11,5,4,8,12,8,4,8,14,8,4,8,15,5,4,8,16,8,4,8,17,5,4,8,18,8,4,8,19,8,4,8,20,8,4,8,21,8,4,8,22,5,4,8,24,94,4,8,25,89,5,8,1,89,5,8,2,95,5,8,4,8,5,8,5,9,5,8,6,9,5,8,9,54,5,8,11,54,5,8,14,9,5,8,15,51,5,8,22,8,5,8,24,94,5,8,25,89,6,8,1,89,6,8,2,95,6,8,4,8,6,8,15,5,6,8,22,8,6,8,24,94,6,8,25,89,7,8,1,89,7,8,2,95,7,8,4,8,7,8,16,31,7,8,22,8,7,8,24,94,7,8,25,89,8,8,1,89,8,8,2,95,8,8,4,8,8,8,5,9,8,8,16,31,8,8,22,8,8,8,24,94,8,8,25,89,9,8,1,89,9,8,2,95,9,8,4,5,9,8,5,48,9,8,15,5,9,8,22,5,9,8,24,94,9,8,25,89,10,8,1,89,10,8,2,95,10,8,4,8,10,8,15,51,10,8,22,8,10,8,24,94,10,8,25,89,
      11,8,1,7,11,8,2,96,11,8,4,5,11,8,5,48,11,8,15,5,11,8,22,5,11,8,24,97,11,8,25,7,12,8,1,88,12,8,3,8,12,8,4,8,12,8,10,50,12,8,15,98,12,8,16,6,12,8,17,6,12,8,22,8,12,8,23,8,12,8,24,9,12,8,25,88,13,8,3,52,13,8,9,46,13,8,10,99,13,8,11,48,13,8,15,77,13,8,18,5,13,8,19,6,13,8,20,6,13,8,21,5,13,8,23,52,14,8,1,88,14,8,3,8,14,8,4,8,14,8,5,9,14,8,10,54,14,8,15,98,14,8,16,6,14,8,17,6,14,8,22,8,14,8,23,8,14,8,24,9,14,8,25,88,15,8,1,7,15,8,2,93,15,8,4,5,15,8,5,48,15,8,15,5,15,8,16,6,15,8,22,5,15,8,24,100,15,8,25,7,16,8,1,89,16,8,2,95,16,8,4,8,16,8,15,51,16,8,16,150,16,8,22,8,16,8,24,94,16,8,25,89,17,8,1,89,17,8,2,95,17,8,4,5,17,8,5,48,17,8,15,5,17,8,22,5,17,8,24,94,17,8,25,89,18,8,1,89,18,8,2,95,18,8,4,8,18,8,16,31,18,8,22,8,18,8,24,94,18,8,25,89,19,8,1,89,19,8,2,95,19,8,4,8,19,8,16,31,19,8,22,8,19,8,24,94,19,8,25,89,20,8,1,89,20,8,2,95,20,8,4,8,20,8,5,9,20,8,15,5,20,8,16,81,20,8,22,8,20,8,24,94,20,8,25,89,21,8,1,89,21,8,2,95,21,8,4,8,21,8,5,9,21,8,6,9,21,8,9,50,21,8,10,9,21,8,11,50,21,8,14,9,21,8,15,51,21,8,22,8,
      21,8,24,94,21,8,25,89,22,8,1,89,22,8,2,95,22,8,4,5,22,8,5,8,22,8,6,8,22,8,7,8,22,8,8,8,22,8,9,5,22,8,10,8,22,8,11,5,22,8,12,8,22,8,14,8,22,8,15,5,22,8,16,8,22,8,17,5,22,8,18,8,22,8,19,8,22,8,20,8,22,8,21,8,22,8,22,5,22,8,24,94,22,8,25,89,23,8,1,7,23,8,2,95,23,8,3,15,23,8,12,8,23,8,13,47,23,8,14,8,23,8,23,15,23,8,24,97,23,8,25,7,24,8,1,88,24,8,2,12,24,8,3,101,24,8,4,102,24,8,5,102,24,8,6,102,24,8,7,102,24,8,8,102,24,8,9,102,24,8,10,102,24,8,11,103,24,8,12,9,24,8,14,9,24,8,15,101,24,8,16,102,24,8,17,102,24,8,18,102,24,8,19,102,24,8,20,102,24,8,21,102,24,8,22,102,24,8,23,103,24,8,24,12,24,8,25,88,25,8,2,88,25,8,3,7,25,8,4,89,25,8,5,89,25,8,6,89,25,8,7,89,25,8,8,89,25,8,9,89,25,8,10,89,25,8,11,7,25,8,12,88,25,8,14,88,25,8,15,7,25,8,16,89,25,8,17,89,25,8,18,89,25,8,19,89,25,8,20,89,25,8,21,89,25,8,22,89,25,8,23,7,25,8,24,88,1,9,1,7,1,9,2,104,1,9,12,105,1,9,13,88,1,9,14,104,1,9,24,105,1,9,25,7,2,9,1,106,2,9,2,107,2,9,12,95,2,9,13,67,2,9,14,94,2,9,24,107,2,9,25,106,3,9,4,107,3,9,5,107,3,9,6,107,3,9,7,107,3,9,8,107,3,9,9,107,3,9,10,107,
      3,9,11,107,3,9,12,95,3,9,13,8,3,9,14,94,3,9,15,107,3,9,16,107,3,9,17,107,3,9,18,107,3,9,19,107,3,9,20,107,3,9,21,107,3,9,22,107,4,9,3,107,4,9,4,107,4,9,5,16,4,9,6,16,4,9,7,16,4,9,8,16,4,9,9,16,4,9,10,16,4,9,11,16,4,9,12,16,4,9,13,107,4,9,14,16,4,9,15,16,4,9,16,16,4,9,17,16,4,9,18,16,4,9,19,16,4,9,20,16,4,9,21,16,4,9,22,107,4,9,23,107,5,9,3,107,5,9,4,16,5,9,9,54,5,9,11,54,5,9,15,64,5,9,22,16,5,9,23,107,6,9,3,107,6,9,4,16,6,9,15,5,6,9,22,16,6,9,23,107,7,9,3,107,7,9,4,16,7,9,15,76,7,9,16,31,7,9,22,16,7,9,23,107,8,9,3,107,8,9,4,16,8,9,15,76,8,9,16,31,8,9,22,16,8,9,23,107,9,9,3,107,9,9,4,16,9,9,5,48,9,9,15,5,9,9,22,16,9,9,23,107,10,9,3,107,10,9,4,16,10,9,15,51,10,9,16,67,10,9,21,67,10,9,22,16,10,9,23,107,11,9,3,107,11,9,4,16,11,9,5,48,11,9,15,5,11,9,22,16,11,9,23,107,12,9,1,108,12,9,2,91,12,9,3,91,12,9,4,16,12,9,15,109,12,9,16,6,12,9,17,6,12,9,22,16,12,9,23,91,12,9,24,91,12,9,25,108,13,9,1,88,13,9,2,67,13,9,3,8,13,9,4,107,13,9,10,57,13,9,15,76,13,9,18,5,13,9,19,6,13,9,20,6,13,9,21,5,13,9,22,107,13,9,23,8,13,9,24,67,
      13,9,25,88,14,9,1,106,14,9,2,102,14,9,3,102,14,9,4,16,14,9,15,109,14,9,16,6,14,9,17,6,14,9,22,16,14,9,23,101,14,9,24,102,14,9,25,106,15,9,3,107,15,9,4,16,15,9,5,48,15,9,15,5,15,9,16,6,15,9,22,16,15,9,23,107,16,9,3,107,16,9,4,16,16,9,15,51,16,9,16,67,16,9,21,67,16,9,22,16,16,9,23,107,17,9,3,107,17,9,4,16,17,9,5,48,17,9,15,5,17,9,22,16,17,9,23,107,18,9,3,107,18,9,4,16,18,9,15,76,18,9,16,31,18,9,22,16,18,9,23,107,19,9,3,107,19,9,4,16,19,9,15,76,19,9,16,31,19,9,22,16,19,9,23,107,20,9,3,107,20,9,4,16,20,9,15,5,20,9,16,81,20,9,22,16,20,9,23,107,21,9,3,107,21,9,4,16,21,9,5,9,21,9,9,50,21,9,11,50,21,9,15,64,21,9,22,16,21,9,23,107,22,9,3,107,22,9,4,107,22,9,5,16,22,9,6,16,22,9,7,16,22,9,8,16,22,9,9,16,22,9,10,16,22,9,11,16,22,9,12,16,22,9,13,107,22,9,14,16,22,9,15,16,22,9,16,16,22,9,17,16,22,9,18,16,22,9,19,16,22,9,20,16,22,9,21,16,22,9,22,107,22,9,23,107,23,9,4,107,23,9,5,107,23,9,6,107,23,9,7,107,23,9,8,107,23,9,9,107,23,9,10,107,23,9,11,107,23,9,12,93,23,9,13,8,23,9,14,94,23,9,15,107,23,9,16,107,23,9,17,107,23,9,18,107,23,9,19,107,23,9,20,107,23,9,21,107,23,9,22,107,24,9,1,108,24,9,2,107,
      24,9,12,95,24,9,13,67,24,9,14,94,24,9,24,107,24,9,25,108,25,9,1,7,25,9,2,104,25,9,12,105,25,9,13,88,25,9,14,104,25,9,24,105,25,9,25,7,1,10,1,89,1,10,13,89,1,10,25,89,2,10,13,89,3,10,13,89,4,10,13,89,5,10,5,89,5,10,6,89,5,10,7,89,5,10,8,89,5,10,9,89,5,10,10,89,5,10,11,89,5,10,12,89,5,10,13,89,5,10,14,89,5,10,15,89,5,10,16,89,5,10,17,89,5,10,18,89,5,10,19,89,5,10,20,89,5,10,21,89,6,10,5,89,6,10,6,13,6,10,7,11,6,10,8,13,6,10,9,11,6,10,10,13,6,10,11,11,6,10,12,13,6,10,13,11,6,10,14,13,6,10,15,11,6,10,16,13,6,10,17,11,6,10,18,13,6,10,19,11,6,10,20,13,6,10,21,89,7,10,5,89,7,10,6,11,7,10,7,65,7,10,8,65,7,10,9,65,7,10,10,65,7,10,11,65,7,10,12,65,7,10,13,65,7,10,14,10,7,10,15,11,7,10,16,65,7,10,17,65,7,10,18,65,7,10,19,65,7,10,20,11,7,10,21,89,8,10,5,89,8,10,6,13,8,10,7,65,8,10,8,65,8,10,9,65,8,10,10,65,8,10,11,65,8,10,12,65,8,10,13,65,8,10,14,10,8,10,15,11,8,10,16,65,8,10,17,65,8,10,18,65,8,10,19,65,8,10,20,13,8,10,21,89,9,10,5,89,9,10,6,11,9,10,7,65,9,10,8,65,9,10,9,65,9,10,10,65,9,10,11,65,9,10,12,65,9,10,13,65,9,10,14,10,9,10,15,5,9,10,16,65,9,10,17,65,9,10,18,65,
      9,10,19,65,9,10,20,11,9,10,21,89,10,10,5,89,10,10,6,13,10,10,7,65,10,10,8,65,10,10,9,65,10,10,10,65,10,10,11,65,10,10,12,65,10,10,13,65,10,10,14,10,10,10,15,11,10,10,16,10,10,10,17,65,10,10,18,65,10,10,19,65,10,10,20,13,10,10,21,89,11,10,5,89,11,10,6,11,11,10,7,65,11,10,8,65,11,10,9,65,11,10,10,65,11,10,11,65,11,10,12,65,11,10,13,65,11,10,14,10,11,10,15,5,11,10,16,65,11,10,17,65,11,10,18,65,11,10,19,65,11,10,20,11,11,10,21,89,12,10,5,89,12,10,6,13,12,10,7,65,12,10,8,65,12,10,9,65,12,10,10,65,12,10,11,65,12,10,12,65,12,10,13,65,12,10,14,10,12,10,15,11,12,10,16,6,12,10,17,6,12,10,18,65,12,10,19,65,12,10,20,13,12,10,21,89,13,10,1,89,13,10,2,89,13,10,3,89,13,10,4,89,13,10,5,89,13,10,6,11,13,10,7,65,13,10,8,65,13,10,9,65,13,10,10,10,13,10,11,65,13,10,12,65,13,10,13,65,13,10,14,10,13,10,15,11,13,10,16,12,13,10,17,1,13,10,18,5,13,10,19,6,13,10,20,11,13,10,21,89,13,10,22,89,13,10,23,89,13,10,24,89,13,10,25,89,14,10,5,89,14,10,6,13,14,10,7,65,14,10,8,65,14,10,9,65,14,10,10,65,14,10,11,65,14,10,12,65,14,10,13,65,14,10,14,10,14,10,15,11,14,10,16,6,14,10,17,6,14,10,18,65,14,10,19,65,14,10,20,13,14,10,21,89,15,10,5,89,15,10,6,11,15,10,7,65,15,10,8,65,
      15,10,9,65,15,10,10,65,15,10,11,65,15,10,12,65,15,10,13,65,15,10,14,10,15,10,15,5,15,10,16,65,15,10,17,65,15,10,18,65,15,10,19,65,15,10,20,11,15,10,21,89,16,10,5,89,16,10,6,13,16,10,7,65,16,10,8,65,16,10,9,65,16,10,10,65,16,10,11,65,16,10,12,65,16,10,13,65,16,10,14,10,16,10,15,11,16,10,16,150,16,10,17,65,16,10,18,65,16,10,19,65,16,10,20,13,16,10,21,89,17,10,5,89,17,10,6,11,17,10,7,65,17,10,8,65,17,10,9,65,17,10,10,65,17,10,11,65,17,10,12,65,17,10,13,65,17,10,14,10,17,10,15,5,17,10,16,65,17,10,17,65,17,10,18,65,17,10,19,65,17,10,20,11,17,10,21,89,18,10,5,89,18,10,6,13,18,10,7,65,18,10,8,65,18,10,9,65,18,10,10,65,18,10,11,65,18,10,12,65,18,10,13,65,18,10,14,10,18,10,15,11,18,10,16,65,18,10,17,65,18,10,18,65,18,10,19,65,18,10,20,13,18,10,21,89,19,10,5,89,19,10,6,11,19,10,7,65,19,10,8,65,19,10,9,65,19,10,10,65,19,10,11,65,19,10,12,65,19,10,13,65,19,10,14,10,19,10,15,11,19,10,16,65,19,10,17,65,19,10,18,65,19,10,19,65,19,10,20,11,19,10,21,89,20,10,5,89,20,10,6,13,20,10,7,11,20,10,8,13,20,10,9,11,20,10,10,13,20,10,11,11,20,10,12,13,20,10,13,11,20,10,14,13,20,10,15,11,20,10,16,13,20,10,17,11,20,10,18,13,20,10,19,11,20,10,20,13,20,10,21,89,21,10,5,89,21,10,6,89,
      21,10,7,89,21,10,8,89,21,10,9,89,21,10,10,89,21,10,11,89,21,10,12,89,21,10,13,89,21,10,14,89,21,10,15,89,21,10,16,89,21,10,17,89,21,10,18,89,21,10,19,89,21,10,20,89,21,10,21,89,22,10,13,89,23,10,13,89,24,10,13,89,25,10,1,89,25,10,13,89,25,10,25,89,6,11,7,80,6,11,8,47,6,11,9,75,6,11,10,75,6,11,11,47,6,11,12,47,6,11,13,47,6,11,14,47,6,11,15,47,6,11,16,75,6,11,17,75,6,11,18,47,6,11,19,110,7,11,6,80,7,11,7,5,7,11,8,111,7,11,11,59,7,11,15,59,7,11,18,112,7,11,19,5,7,11,20,110,8,11,6,52,8,11,7,113,8,11,8,6,8,11,9,8,8,11,10,8,8,11,11,6,8,11,12,8,8,11,13,8,8,11,14,8,8,11,15,6,8,11,16,8,8,11,17,8,8,11,18,6,8,11,19,114,8,11,20,52,9,11,6,76,9,11,8,8,9,11,9,142,9,11,10,142,9,11,14,153,9,11,18,8,9,11,20,76,10,11,6,76,10,11,8,8,10,11,9,154,10,11,14,152,10,11,15,151,10,11,18,8,10,11,20,78,11,11,6,52,11,11,7,62,11,11,8,6,11,11,11,141,11,11,12,141,11,11,13,141,11,11,14,141,11,11,15,141,11,11,17,6,11,11,18,6,11,11,19,63,11,11,20,52,12,11,6,52,12,11,8,8,12,11,11,141,12,11,12,141,12,11,13,141,12,11,14,141,12,11,15,141,12,11,18,8,12,11,20,52,13,11,6,52,13,11,8,55,13,11,11,141,13,11,12,141,13,11,13,141,13,11,14,141,13,11,15,141,13,11,18,115,
      13,11,20,52,14,11,6,52,14,11,8,8,14,11,11,141,14,11,12,141,14,11,13,141,14,11,14,141,14,11,15,141,14,11,18,8,14,11,20,52,15,11,6,52,15,11,7,62,15,11,8,6,15,11,11,141,15,11,12,141,15,11,13,141,15,11,14,141,15,11,15,141,15,11,17,6,15,11,18,6,15,11,19,63,15,11,20,52,16,11,6,76,16,11,8,8,16,11,16,150,16,11,18,8,16,11,20,78,17,11,6,76,17,11,8,8,17,11,9,143,17,11,17,155,17,11,18,8,17,11,20,78,18,11,6,52,18,11,7,112,18,11,8,6,18,11,9,8,18,11,10,8,18,11,11,6,18,11,12,8,18,11,13,116,18,11,14,8,18,11,15,6,18,11,16,8,18,11,17,8,18,11,18,6,18,11,19,111,18,11,20,52,19,11,6,79,19,11,7,5,19,11,8,114,19,11,11,66,19,11,15,66,19,11,18,113,19,11,19,5,19,11,20,117,20,11,7,79,20,11,8,47,20,11,9,82,20,11,10,82,20,11,11,47,20,11,12,47,20,11,13,47,20,11,14,47,20,11,15,47,20,11,16,82,20,11,17,82,20,11,18,47,20,11,19,117,7,12,7,5,7,12,8,111,7,12,11,59,7,12,15,59,7,12,18,112,7,12,19,5,8,12,7,113,8,12,8,6,8,12,9,19,8,12,10,19,8,12,11,6,8,12,12,8,8,12,14,8,8,12,15,6,8,12,16,19,8,12,17,19,8,12,18,6,8,12,19,114,9,12,8,30,9,12,13,45,9,12,18,31,10,12,8,30,10,12,18,31,11,12,7,62,11,12,8,6,11,12,17,6,11,12,18,6,11,12,19,63,12,12,8,8,12,12,18,8,13,12,8,61,
      13,12,18,118,14,12,8,8,14,12,18,8,15,12,7,62,15,12,8,6,15,12,17,6,15,12,18,6,15,12,19,63,16,12,8,30,16,12,16,150,16,12,18,31,17,12,8,30,17,12,16,19,17,12,17,19,17,12,18,31,18,12,7,112,18,12,8,6,18,12,9,45,18,12,10,45,18,12,11,6,18,12,12,8,18,12,13,119,18,12,14,8,18,12,15,6,18,12,18,6,18,12,19,111,19,12,7,5,19,12,8,114,19,12,11,66,19,12,15,66,19,12,18,113,19,12,19,5,6,13,6,67,6,13,20,67,7,13,7,5,7,13,8,111,7,13,11,59,7,13,15,59,7,13,18,112,7,13,19,5,8,13,7,113,8,13,8,6,8,13,9,19,8,13,10,19,8,13,11,6,8,13,12,8,8,13,14,8,8,13,15,6,8,13,16,19,8,13,17,19,8,13,18,6,8,13,19,114,9,13,8,30,9,13,11,120,9,13,13,45,9,13,15,120,9,13,18,31,10,13,8,30,10,13,18,31,11,13,7,62,11,13,8,6,11,13,17,6,11,13,18,6,11,13,19,63,12,13,8,8,12,13,18,8,13,13,8,64,13,13,9,67,13,13,13,67,13,13,18,73,14,13,8,8,14,13,18,8,15,13,7,62,15,13,8,6,15,13,17,6,15,13,18,6,15,13,19,63,16,13,8,30,16,13,16,150,16,13,18,31,17,13,8,30,17,13,16,19,17,13,17,19,17,13,18,31,18,13,7,112,18,13,8,6,18,13,9,45,18,13,10,45,18,13,11,6,18,13,12,8,18,13,13,72,18,13,14,8,18,13,15,6,18,13,18,6,18,13,19,111,19,13,7,5,19,13,8,114,19,13,11,66,19,13,15,66,19,13,18,113,
      19,13,19,5,20,13,6,67,20,13,20,67,5,14,7,88,5,14,8,88,5,14,9,88,5,14,10,88,5,14,11,88,5,14,15,88,5,14,16,88,5,14,17,88,5,14,18,88,5,14,19,88,6,14,6,80,6,14,7,11,6,14,8,121,6,14,9,122,6,14,10,122,6,14,11,121,6,14,12,122,6,14,13,75,6,14,14,122,6,14,15,121,6,14,16,122,6,14,17,122,6,14,18,121,6,14,19,11,6,14,20,110,7,14,5,88,7,14,6,13,7,14,7,5,7,14,8,7,7,14,9,69,7,14,10,69,7,14,11,7,7,14,12,69,7,14,13,69,7,14,14,69,7,14,15,7,7,14,16,69,7,14,17,69,7,14,18,7,7,14,19,5,7,14,20,13,7,14,21,88,8,14,5,88,8,14,6,123,8,14,7,7,8,14,8,6,8,14,9,8,8,14,10,8,8,14,11,6,8,14,12,8,8,14,13,8,8,14,14,8,8,14,15,6,8,14,16,8,8,14,17,8,8,14,18,6,8,14,19,7,8,14,20,124,8,14,21,88,9,14,5,88,9,14,6,125,9,14,7,64,9,14,8,8,9,14,12,67,9,14,14,67,9,14,18,8,9,14,19,73,9,14,20,126,9,14,21,88,10,14,5,88,10,14,6,125,10,14,7,64,10,14,8,8,10,14,17,67,10,14,18,8,10,14,19,73,10,14,20,126,10,14,21,88,11,14,5,88,11,14,6,123,11,14,7,7,11,14,8,6,11,14,17,6,11,14,18,6,11,14,19,7,11,14,20,124,11,14,21,88,12,14,6,125,12,14,7,64,12,14,8,8,12,14,18,8,12,14,19,73,12,14,20,126,13,14,6,78,13,14,7,64,13,14,8,8,13,14,9,81,
      13,14,13,81,13,14,17,67,13,14,18,8,13,14,19,73,13,14,20,78,14,14,6,125,14,14,7,64,14,14,8,8,14,14,18,8,14,14,19,73,14,14,20,126,15,14,5,88,15,14,6,123,15,14,7,7,15,14,8,6,15,14,17,6,15,14,18,6,15,14,19,7,15,14,20,124,15,14,21,88,16,14,5,88,16,14,6,125,16,14,7,64,16,14,8,8,16,14,16,150,16,14,17,67,16,14,18,8,16,14,19,73,16,14,20,126,16,14,21,88,17,14,5,88,17,14,6,126,17,14,7,64,17,14,8,8,17,14,10,67,17,14,18,8,17,14,19,73,17,14,20,126,17,14,21,88,18,14,5,88,18,14,6,123,18,14,7,7,18,14,8,6,18,14,9,8,18,14,10,8,18,14,11,6,18,14,12,8,18,14,13,8,18,14,14,8,18,14,15,6,18,14,16,8,18,14,17,8,18,14,18,6,18,14,19,7,18,14,20,124,18,14,21,88,19,14,5,88,19,14,6,13,19,14,7,5,19,14,8,7,19,14,9,72,19,14,10,72,19,14,11,7,19,14,12,72,19,14,13,72,19,14,14,72,19,14,15,7,19,14,16,72,19,14,17,72,19,14,18,7,19,14,19,5,19,14,20,13,19,14,21,88,20,14,6,79,20,14,7,11,20,14,8,127,20,14,9,128,20,14,10,128,20,14,11,127,20,14,12,128,20,14,13,82,20,14,14,128,20,14,15,127,20,14,16,128,20,14,17,128,20,14,18,127,20,14,19,11,20,14,20,117,21,14,7,88,21,14,8,88,21,14,9,88,21,14,10,88,21,14,11,88,21,14,15,88,21,14,16,88,21,14,17,88,21,14,18,88,21,14,19,88,5,15,5,88,5,15,6,17,
      5,15,7,89,5,15,11,89,5,15,12,17,5,15,13,88,5,15,14,17,5,15,15,89,5,15,19,89,5,15,20,17,5,15,21,88,6,15,5,17,6,15,6,16,6,15,7,91,6,15,8,91,6,15,9,91,6,15,10,91,6,15,11,91,6,15,12,92,6,15,13,67,6,15,14,90,6,15,15,91,6,15,16,91,6,15,17,91,6,15,18,91,6,15,19,92,6,15,20,16,6,15,21,17,7,15,5,89,7,15,6,93,7,15,7,15,7,15,19,15,7,15,20,94,7,15,21,89,8,15,6,95,8,15,8,6,8,15,9,8,8,15,10,8,8,15,11,6,8,15,12,8,8,15,13,8,8,15,14,8,8,15,15,6,8,15,16,8,8,15,17,8,8,15,18,6,8,15,20,94,9,15,6,95,9,15,8,8,9,15,9,65,9,15,10,65,9,15,11,65,9,15,12,10,9,15,13,65,9,15,14,10,9,15,15,65,9,15,16,65,9,15,17,65,9,15,18,8,9,15,20,94,10,15,6,95,10,15,8,8,10,15,9,65,10,15,10,65,10,15,11,65,10,15,12,65,10,15,13,65,10,15,14,65,10,15,15,65,10,15,16,65,10,15,17,10,10,15,18,8,10,15,20,94,11,15,5,89,11,15,6,95,11,15,8,6,11,15,9,65,11,15,10,65,11,15,11,65,11,15,12,65,11,15,13,65,11,15,14,65,11,15,15,65,11,15,16,65,11,15,17,6,11,15,18,6,11,15,20,94,11,15,21,89,12,15,5,17,12,15,6,96,12,15,8,8,12,15,9,65,12,15,10,65,12,15,11,65,12,15,12,65,12,15,13,65,12,15,14,65,12,15,15,65,12,15,16,65,12,15,17,65,12,15,18,8,12,15,20,97,
      12,15,21,17,13,15,5,88,13,15,6,67,13,15,8,8,13,15,9,10,13,15,10,65,13,15,11,65,13,15,12,65,13,15,13,65,13,15,14,65,13,15,15,65,13,15,16,65,13,15,17,1,13,15,18,8,13,15,20,67,13,15,21,88,14,15,5,17,14,15,6,93,14,15,8,8,14,15,9,65,14,15,10,65,14,15,11,65,14,15,12,65,14,15,13,65,14,15,14,65,14,15,15,65,14,15,16,65,14,15,17,65,14,15,18,8,14,15,20,100,14,15,21,17,15,15,5,89,15,15,6,95,15,15,8,6,15,15,9,65,15,15,10,65,15,15,11,65,15,15,12,65,15,15,13,65,15,15,14,65,15,15,15,65,15,15,16,65,15,15,17,6,15,15,18,6,15,15,20,94,15,15,21,89,16,15,6,95,16,15,8,8,16,15,9,65,16,15,10,65,16,15,11,65,16,15,12,65,16,15,13,65,16,15,14,65,16,15,15,65,16,15,16,150,16,15,17,10,16,15,18,8,16,15,20,94,17,15,6,95,17,15,8,8,17,15,9,65,17,15,10,10,17,15,11,65,17,15,12,65,17,15,13,65,17,15,14,65,17,15,15,65,17,15,16,65,17,15,17,65,17,15,18,8,17,15,20,94,18,15,6,95,18,15,8,6,18,15,9,8,18,15,10,8,18,15,11,6,18,15,12,8,18,15,13,8,18,15,14,8,18,15,15,6,18,15,16,8,18,15,17,8,18,15,18,6,18,15,20,94,19,15,5,89,19,15,6,96,19,15,7,15,19,15,19,15,19,15,20,97,19,15,21,89,20,15,5,17,20,15,6,16,20,15,7,101,20,15,8,102,20,15,9,102,20,15,10,102,20,15,11,102,20,15,12,103,20,15,13,67,
      20,15,14,101,20,15,15,102,20,15,16,102,20,15,17,102,20,15,18,102,20,15,19,103,20,15,20,16,20,15,21,17,21,15,5,88,21,15,6,17,21,15,7,89,21,15,11,89,21,15,12,17,21,15,13,88,21,15,14,17,21,15,15,89,21,15,19,89,21,15,20,17,21,15,21,88,5,16,5,89,5,16,13,89,5,16,21,89,6,16,13,89,7,16,8,107,7,16,9,107,7,16,10,107,7,16,11,107,7,16,12,107,7,16,13,89,7,16,14,107,7,16,15,107,7,16,16,107,7,16,17,107,7,16,18,107,8,16,7,107,8,16,8,16,8,16,9,16,8,16,10,16,8,16,11,16,8,16,12,16,8,16,13,16,8,16,14,16,8,16,15,16,8,16,16,16,8,16,17,16,8,16,18,16,8,16,19,107,9,16,7,107,9,16,8,16,9,16,9,5,9,16,10,8,9,16,11,8,9,16,12,8,9,16,13,8,9,16,14,8,9,16,15,8,9,16,16,8,9,16,17,5,9,16,18,16,9,16,19,107,10,16,7,107,10,16,8,16,10,16,9,8,10,16,15,149,10,16,17,8,10,16,18,16,10,16,19,107,11,16,7,107,11,16,8,16,11,16,9,8,11,16,13,141,11,16,17,8,11,16,18,16,11,16,19,107,12,16,7,107,12,16,8,16,12,16,9,8,12,16,11,16,12,16,17,8,12,16,18,16,12,16,19,107,13,16,5,89,13,16,6,89,13,16,7,89,13,16,8,16,13,16,9,8,13,16,11,16,13,16,18,16,13,16,19,89,13,16,20,89,13,16,21,89,14,16,7,107,14,16,8,16,14,16,9,8,14,16,11,16,14,16,17,8,14,16,18,16,14,16,19,107,15,16,7,107,15,16,8,16,
      15,16,9,8,15,16,13,141,15,16,16,6,15,16,17,8,15,16,18,16,15,16,19,107,16,16,7,107,16,16,8,16,16,16,9,8,16,16,15,155,16,16,16,150,16,16,17,8,16,16,18,16,16,16,19,107,17,16,7,107,17,16,8,16,17,16,9,5,17,16,10,8,17,16,11,8,17,16,12,8,17,16,13,8,17,16,14,8,17,16,15,8,17,16,16,8,17,16,17,5,17,16,18,16,17,16,19,107,18,16,7,107,18,16,8,16,18,16,9,16,18,16,10,16,18,16,11,16,18,16,12,16,18,16,13,16,18,16,14,16,18,16,15,16,18,16,16,16,18,16,17,16,18,16,18,16,18,16,19,107,19,16,8,107,19,16,9,107,19,16,10,107,19,16,11,107,19,16,12,107,19,16,13,89,19,16,14,107,19,16,15,107,19,16,16,107,19,16,17,107,19,16,18,107,20,16,13,89,21,16,5,89,21,16,13,89,21,16,21,89,8,17,8,88,8,17,9,59,8,17,17,59,8,17,18,88,9,17,8,62,9,17,9,5,9,17,10,8,9,17,11,8,9,17,12,129,9,17,13,57,9,17,14,130,9,17,15,8,9,17,16,8,9,17,17,5,9,17,18,63,10,17,9,8,10,17,17,8,11,17,9,8,11,17,17,8,12,17,9,131,12,17,11,156,12,17,17,131,13,17,9,57,13,17,11,143,13,17,18,129,14,17,9,132,14,17,11,156,14,17,17,132,15,17,9,8,15,17,16,6,15,17,17,8,16,17,9,8,16,17,16,150,16,17,17,8,17,17,8,62,17,17,9,5,17,17,10,8,17,17,11,8,17,17,12,129,17,17,13,57,17,17,14,130,17,17,15,8,17,17,16,8,17,17,17,5,17,17,18,63,
      18,17,8,88,18,17,9,66,18,17,17,66,18,17,18,88,8,18,9,89,8,18,10,88,8,18,11,67,8,18,15,67,8,18,16,88,8,18,17,89,9,18,8,89,9,18,9,89,9,18,10,7,9,18,11,8,9,18,12,47,9,18,13,47,9,18,14,47,9,18,15,8,9,18,16,7,9,18,17,89,9,18,18,89,10,18,8,88,10,18,9,7,10,18,17,7,10,18,18,88,11,18,8,67,11,18,9,8,11,18,17,8,11,18,18,67,12,18,9,52,12,18,17,52,13,18,9,52,13,18,17,52,14,18,9,52,14,18,17,52,15,18,8,67,15,18,9,8,15,18,16,6,15,18,17,8,15,18,18,67,16,18,8,88,16,18,9,7,16,18,16,150,16,18,17,7,16,18,18,88,17,18,8,89,17,18,9,89,17,18,10,7,17,18,11,8,17,18,12,47,17,18,13,47,17,18,14,47,17,18,15,8,17,18,16,7,17,18,17,89,17,18,18,89,18,18,9,89,18,18,10,88,18,18,11,67,18,18,15,67,18,18,16,88,18,18,17,89,8,19,11,105,8,19,12,88,8,19,14,88,8,19,15,104,9,19,11,95,9,19,12,133,9,19,13,57,9,19,14,134,9,19,15,94,10,19,10,107,10,19,11,95,10,19,13,67,10,19,15,94,10,19,16,107,11,19,8,108,11,19,9,91,11,19,10,91,11,19,11,92,11,19,15,90,11,19,16,91,11,19,17,91,11,19,18,108,12,19,8,88,12,19,9,135,12,19,17,135,12,19,18,88,13,19,9,57,13,19,10,67,13,19,13,67,13,19,16,67,13,19,17,57,14,19,8,88,14,19,9,136,14,19,17,136,14,19,18,88,15,19,8,106,15,19,9,102,15,19,10,102,
      15,19,11,103,15,19,15,101,15,19,16,102,15,19,17,102,15,19,18,106,16,19,10,107,16,19,11,95,16,19,13,67,16,19,15,94,16,19,16,107,17,19,11,95,17,19,12,133,17,19,13,57,17,19,14,134,17,19,15,94,18,19,11,105,18,19,12,88,18,19,14,88,18,19,15,104,8,20,12,105,8,20,13,88,8,20,14,104,9,20,12,95,9,20,13,8,9,20,14,94,10,20,12,95,10,20,13,81,10,20,14,94,11,20,12,95,11,20,14,94,12,20,8,108,12,20,9,91,12,20,10,91,12,20,11,91,12,20,12,92,12,20,14,97,12,20,15,91,12,20,16,91,12,20,17,91,12,20,18,108,13,20,8,88,13,20,9,8,13,20,10,81,13,20,16,81,13,20,17,8,13,20,18,88,14,20,8,106,14,20,9,102,14,20,10,102,14,20,11,102,14,20,12,93,14,20,14,101,14,20,15,102,14,20,16,102,14,20,17,102,14,20,18,106,15,20,12,95,15,20,14,94,16,20,12,95,16,20,13,81,16,20,14,94,17,20,12,95,17,20,13,8,17,20,14,94,18,20,12,105,18,20,13,88,18,20,14,104,8,21,13,17,9,21,13,89,10,21,13,89,11,21,13,89,12,21,13,89,13,21,8,17,13,21,9,89,13,21,10,89,13,21,11,89,13,21,12,89,13,21,13,89,13,21,14,89,13,21,15,89,13,21,16,89,13,21,17,89,13,21,18,17,14,21,13,89,15,21,13,89,16,21,13,89,17,21,13,89,18,21,13,17],
  generate(ox, oy, oz, rotation = 0) {
    const S = 27;
    const half = (S - 1) >> 1;
    const v = (((Math.round((Number(rotation) || 0) / 90) % 4) + 4) % 4);
    const out = [];
    const b = this.blocks;
    for (let i = 0; i < b.length; i += 4) {
      const x = b[i];
      const y = b[i + 1];
      const z = b[i + 2];
      const p = b[i + 3];
      let rx = x;
      let rz = z;
      if (v === 1) { rx = S - 1 - z; rz = x; }
      else if (v === 2) { rx = S - 1 - x; rz = S - 1 - z; }
      else if (v === 3) { rx = z; rz = S - 1 - x; }
      out.push({ x: ox + rx - half, y: oy + y, z: oz + rz - half, blockId: this.palette[p][v] });
    }
    return out;
  }
};

const JAPANESE_HOUSE_INTERIOR = {
  id: "japanese_house_interior",
  name: "🏮 日式大宅 · 內裝補強（站在屋內中央使用）",
  desc: "只放家具與榻榻米地板，不覆蓋原有方塊（380 格）",
  anchor: "center",
  yShift: 2,
  clear: [[16, 5, 16], [16, 10, 16], [16, 15, 16]],
  radiusX: 13,
  radiusZ: 13,
  size: [27, 23, 27],
  totalBlocks: 380,
  front: [0, -1],
  palette: [
    // minecraft:grass_block
    ["grass_block", "grass_block", "grass_block", "grass_block"],
    // minecraft:cobblestone
    ["cobblestone", "cobblestone", "cobblestone", "cobblestone"],
    // minecraft:dirt
    ["dirt", "dirt", "dirt", "dirt"],
    // minecraft:stone_bricks
    ["stone_bricks", "stone_bricks", "stone_bricks", "stone_bricks"],
    // minecraft:polished_andesite
    ["polished_andesite", "polished_andesite", "polished_andesite", "polished_andesite"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]", "cherry_log [\"pillar_axis\"=\"y\"]"],
    // minecraft:stripped_cherry_log
    ["stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]", "stripped_cherry_log [\"pillar_axis\"=\"y\"]"],
    // minecraft:polished_deepslate
    ["polished_deepslate", "polished_deepslate", "polished_deepslate", "polished_deepslate"],
    // minecraft:calcite
    ["calcite", "calcite", "calcite", "calcite"],
    // minecraft:cherry_leaves
    ["cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]"],
    // minecraft:cherry_slab
    ["cherry_planks", "cherry_planks", "cherry_planks", "cherry_planks"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]"],
    // minecraft:cherry_planks
    ["cherry_planks", "cherry_planks", "cherry_planks", "cherry_planks"],
    // minecraft:cherry_log
    ["cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]", "cherry_log [\"pillar_axis\"=\"x\"]", "cherry_log [\"pillar_axis\"=\"z\"]"],
    // minecraft:cherry_leaves
    ["cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]", "cherry_leaves [\"persistent_bit\"=true,\"update_bit\"=false]"],
    // minecraft:dark_oak_slab
    ["dark_oak_planks", "dark_oak_planks", "dark_oak_planks", "dark_oak_planks"],
    // minecraft:dark_oak_planks
    ["dark_oak_planks", "dark_oak_planks", "dark_oak_planks", "dark_oak_planks"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate", "polished_deepslate", "polished_deepslate", "polished_deepslate"],
    // minecraft:stripped_cherry_log
    ["stripped_cherry_log [\"pillar_axis\"=\"x\"]", "stripped_cherry_log [\"pillar_axis\"=\"z\"]", "stripped_cherry_log [\"pillar_axis\"=\"x\"]", "stripped_cherry_log [\"pillar_axis\"=\"z\"]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:mud
    ["mud", "mud", "mud", "mud"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:pink_petals
    ["pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]", "pink_petals [\"growth\"=3]"],
    // minecraft:pink_petals
    ["pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]", "pink_petals [\"growth\"=1]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:stone_brick_stairs
    ["stone_brick_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "stone_brick_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=true]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=true]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:stone_brick_wall
    ["stone_brick_wall", "stone_brick_wall", "stone_brick_wall", "stone_brick_wall"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:ladder
    ["ladder [\"facing_direction\"=2]", "ladder [\"facing_direction\"=5]", "ladder [\"facing_direction\"=3]", "ladder [\"facing_direction\"=4]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]"],
    // minecraft:cherry_slab
    ["cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]", "cherry_slab [\"top_slot_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:lantern
    ["lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]", "lantern [\"hanging\"=true]"],
    // minecraft:lantern
    ["lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]", "lantern [\"hanging\"=false]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]"],
    // minecraft:cherry_stairs
    ["cherry_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "cherry_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_slab
    ["cherry_slab", "cherry_slab", "cherry_slab", "cherry_slab"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:chain
    ["chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]", "chain [\"pillar_axis\"=\"y\"]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=false]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=true,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_button
    ["cherry_button [\"facing_direction\"=5,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=3,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=4,\"button_pressed_bit\"=false]", "cherry_button [\"facing_direction\"=2,\"button_pressed_bit\"=false]"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]", "polished_deepslate_slab [\"top_slot_bit\"=true]"],
    // minecraft:polished_deepslate_slab
    ["polished_deepslate_slab", "polished_deepslate_slab", "polished_deepslate_slab", "polished_deepslate_slab"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:cherry_trapdoor
    ["cherry_trapdoor [\"direction\"=3,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=0,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=1,\"upside_down_bit\"=false,\"open_bit\"=false]", "cherry_trapdoor [\"direction\"=2,\"upside_down_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_stairs
    ["dark_oak_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "dark_oak_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:dark_oak_slab
    ["dark_oak_slab", "dark_oak_slab", "dark_oak_slab", "dark_oak_slab"],
    // minecraft:polished_deepslate_stairs
    ["polished_deepslate_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_deepslate_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=0,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=false,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=false,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:cherry_fence
    ["cherry_fence", "cherry_fence", "cherry_fence", "cherry_fence"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]"],
    // minecraft:cherry_door
    ["cherry_door [\"direction\"=0,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=1,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]", "cherry_door [\"direction\"=2,\"upper_block_bit\"=true,\"door_hinge_bit\"=false,\"open_bit\"=false]", "cherry_door [\"direction\"=3,\"upper_block_bit\"=true,\"door_hinge_bit\"=true,\"open_bit\"=false]"],
    // minecraft:light
    ["light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]", "light_block [\"block_light_level\"=3]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_deepslate_wall
    ["polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall", "polished_deepslate_wall"],
    // minecraft:cherry_fence_gate
    ["cherry_fence_gate [\"direction\"=2,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=3,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=0,\"open_bit\"=false,\"in_wall_bit\"=true]", "cherry_fence_gate [\"direction\"=1,\"open_bit\"=false,\"in_wall_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=false]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=false]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]"],
    // minecraft:polished_diorite_stairs
    ["polished_diorite_stairs [\"weirdo_direction\"=0,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=2,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=1,\"upside_down_bit\"=true]", "polished_diorite_stairs [\"weirdo_direction\"=3,\"upside_down_bit\"=true]"],
    // minecraft:bell
    ["bell [\"attachment\"=\"hanging\",\"direction\"=1]", "bell [\"attachment\"=\"hanging\",\"direction\"=2]", "bell [\"attachment\"=\"hanging\",\"direction\"=3]", "bell [\"attachment\"=\"hanging\",\"direction\"=0]"],
    // 內裝:stripped_cherry_log
    ["stripped_cherry_log", "stripped_cherry_log", "stripped_cherry_log", "stripped_cherry_log"],
    // 內裝:cherry_log
    ["cherry_log", "cherry_log", "cherry_log", "cherry_log"],
    // 內裝:dark_oak_slab
    ["dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]", "dark_oak_slab [\"top_slot_bit\"=false]"],
    // 內裝:pink_carpet
    ["pink_carpet", "pink_carpet", "pink_carpet", "pink_carpet"],
    // 內裝:chiseled_bookshelf
    ["chiseled_bookshelf", "chiseled_bookshelf", "chiseled_bookshelf", "chiseled_bookshelf"],
    // 內裝:flower_pot
    ["flower_pot", "flower_pot", "flower_pot", "flower_pot"],
    // 內裝:cherry_slab
    ["cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]", "cherry_slab [\"top_slot_bit\"=false]"],
    // 內裝:smoker
    ["smoker [\"facing_direction\"=3]", "smoker [\"facing_direction\"=4]", "smoker [\"facing_direction\"=2]", "smoker [\"facing_direction\"=5]"],
    // 內裝:crafting_table
    ["crafting_table", "crafting_table", "crafting_table", "crafting_table"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]", "barrel [\"facing_direction\"=2,\"open_bit\"=false]", "barrel [\"facing_direction\"=5,\"open_bit\"=false]"],
    // 內裝:cauldron
    ["cauldron", "cauldron", "cauldron", "cauldron"],
    // 內裝:chest
    ["chest [\"facing_direction\"=2]", "chest [\"facing_direction\"=5]", "chest [\"facing_direction\"=3]", "chest [\"facing_direction\"=4]"],
    // 內裝:ladder
    ["ladder [\"facing_direction\"=5]", "ladder [\"facing_direction\"=3]", "ladder [\"facing_direction\"=4]", "ladder [\"facing_direction\"=2]"],
    // 內裝:bed
    ["bed [\"direction\"=2,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=3,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=0,\"head_piece_bit\"=false,\"occupied_bit\"=false]", "bed [\"direction\"=1,\"head_piece_bit\"=false,\"occupied_bit\"=false]"],
    // 內裝:bed
    ["bed [\"direction\"=2,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=3,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=0,\"head_piece_bit\"=true,\"occupied_bit\"=false]", "bed [\"direction\"=1,\"head_piece_bit\"=true,\"occupied_bit\"=false]"],
    // 內裝:lectern
    ["lectern [\"direction\"=0]", "lectern [\"direction\"=1]", "lectern [\"direction\"=2]", "lectern [\"direction\"=3]"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=5,\"open_bit\"=false]", "barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]", "barrel [\"facing_direction\"=2,\"open_bit\"=false]"],
    // 內裝:barrel
    ["barrel [\"facing_direction\"=2,\"open_bit\"=false]", "barrel [\"facing_direction\"=5,\"open_bit\"=false]", "barrel [\"facing_direction\"=3,\"open_bit\"=false]", "barrel [\"facing_direction\"=4,\"open_bit\"=false]"],
    // 內裝:candle
    ["candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]", "candle [\"candles\"=2,\"lit\"=true]"]
  ],
  blocks: [5,1,7,138,5,1,8,139,5,1,9,138,5,1,10,138,5,1,11,138,5,1,16,139,5,1,17,138,5,1,18,138,5,1,19,138,5,1,20,139,5,1,21,138,6,1,6,138,6,1,7,138,6,1,8,139,6,1,9,138,6,1,10,138,6,1,11,138,6,1,12,139,6,1,13,138,6,1,14,138,6,1,16,139,6,1,17,138,6,1,18,138,6,1,19,138,6,1,20,139,6,1,21,138,7,1,5,138,7,1,6,138,7,1,7,138,7,1,8,139,7,1,9,138,7,1,10,138,7,1,11,138,7,1,12,139,7,1,13,138,7,1,14,138,7,1,16,139,7,1,17,138,7,1,18,138,7,1,19,138,7,1,20,139,7,1,21,138,8,1,5,139,8,1,6,139,8,1,7,139,8,1,8,139,8,1,9,139,8,1,10,139,8,1,11,139,8,1,12,139,8,1,13,139,8,1,14,139,8,1,16,139,8,1,17,139,8,1,18,139,8,1,19,139,8,1,20,139,9,1,5,138,9,1,6,138,9,1,7,138,9,1,8,139,9,1,9,138,9,1,10,138,9,1,11,138,9,1,12,139,9,1,13,138,9,1,14,138,9,1,16,139,9,1,17,138,9,1,18,138,9,1,19,138,9,1,20,139,9,1,21,138,10,1,5,138,10,1,6,138,10,1,7,138,10,1,8,139,10,1,9,138,10,1,10,138,10,1,11,138,10,1,12,139,10,1,13,138,10,1,14,138,10,1,16,139,10,1,17,138,10,1,18,138,10,1,19,138,10,1,20,139,10,1,21,138,11,1,5,138,11,1,6,138,11,1,7,138,11,1,8,139,11,1,9,138,11,1,10,138,11,1,11,138,11,1,12,139,11,1,13,138,11,1,14,138,11,1,16,139,
      11,1,17,138,11,1,18,138,11,1,19,138,11,1,20,139,11,1,21,138,12,1,5,139,12,1,6,139,12,1,7,139,12,1,8,139,12,1,9,139,12,1,10,139,12,1,11,139,12,1,12,139,12,1,13,139,12,1,14,139,12,1,18,139,12,1,19,139,12,1,20,139,12,1,21,139,13,1,5,138,13,1,6,138,13,1,7,138,13,1,8,139,13,1,9,138,13,1,10,138,13,1,11,138,13,1,12,139,13,1,13,138,13,1,14,138,13,1,15,138,13,1,16,139,13,1,17,138,14,1,5,138,14,1,6,138,14,1,7,138,14,1,8,139,14,1,9,138,14,1,10,138,14,1,11,138,14,1,12,139,14,1,13,138,14,1,14,138,14,1,18,138,14,1,19,138,14,1,20,139,14,1,21,138,15,1,5,138,15,1,6,138,15,1,7,138,15,1,8,139,15,1,9,138,15,1,10,138,15,1,11,138,15,1,12,139,15,1,13,138,15,1,14,138,15,1,16,139,15,1,17,138,15,1,18,138,15,1,19,138,15,1,20,139,15,1,21,138,16,1,5,139,16,1,6,139,16,1,7,139,16,1,8,139,16,1,9,139,16,1,10,139,16,1,11,139,16,1,12,139,16,1,13,139,16,1,14,139,16,1,16,139,16,1,17,139,16,1,18,139,16,1,19,139,16,1,20,139,16,1,21,139,17,1,5,138,17,1,6,138,17,1,7,138,17,1,8,139,17,1,9,138,17,1,10,138,17,1,11,138,17,1,12,139,17,1,13,138,17,1,14,138,17,1,16,139,17,1,17,138,17,1,18,138,17,1,19,138,17,1,20,139,17,1,21,138,18,1,5,138,18,1,6,138,18,1,7,138,18,1,8,139,18,1,9,138,18,1,10,138,
      18,1,11,138,18,1,12,139,18,1,13,138,18,1,14,138,18,1,16,139,18,1,17,138,18,1,18,138,18,1,19,138,18,1,20,139,19,1,5,138,19,1,6,138,19,1,7,138,19,1,8,139,19,1,9,138,19,1,10,138,19,1,11,138,19,1,12,139,19,1,13,138,19,1,14,138,19,1,16,139,19,1,17,138,19,1,18,138,19,1,19,138,19,1,20,139,19,1,21,138,20,1,6,139,20,1,7,139,20,1,8,139,20,1,9,139,20,1,10,139,20,1,11,139,20,1,12,139,20,1,13,139,20,1,14,139,20,1,16,139,20,1,17,139,20,1,18,139,20,1,19,139,20,1,20,139,20,1,21,139,21,1,7,138,21,1,8,139,21,1,9,138,21,1,10,138,21,1,11,138,21,1,16,139,21,1,17,138,21,1,18,138,21,1,19,138,21,1,20,139,21,1,21,138,5,2,7,145,5,2,8,144,5,2,9,17,5,2,10,17,5,2,11,17,5,2,18,144,5,2,19,144,5,2,20,144,6,2,6,146,6,2,8,147,10,2,9,141,10,2,20,148,11,2,8,140,11,2,9,140,11,2,10,140,11,2,18,141,12,2,7,141,12,2,8,140,12,2,9,140,12,2,10,140,12,2,11,141,12,2,18,140,12,2,19,140,13,2,8,140,13,2,9,140,13,2,10,140,13,2,16,141,13,2,17,140,14,2,7,141,14,2,8,140,14,2,9,140,14,2,10,140,14,2,11,141,14,2,18,140,14,2,19,140,15,2,8,140,15,2,9,140,15,2,10,140,15,2,16,6,15,2,18,141,16,2,9,141,17,2,20,149,21,2,7,144,21,2,8,144,21,2,9,144,21,2,10,144,21,2,11,144,21,2,18,144,21,2,19,144,
      21,2,20,144,5,3,9,142,5,3,11,143,9,6,10,67,12,6,18,140,12,6,19,140,13,6,8,67,13,6,12,67,14,6,18,140,14,6,19,140,15,6,16,6,16,6,16,150,17,6,10,67,9,7,10,81,13,7,8,81,13,7,12,81,15,7,16,6,16,7,16,150,17,7,10,81,15,8,16,6,16,8,16,150,15,9,16,6,16,10,16,150,9,11,9,142,9,11,10,142,9,11,14,153,10,11,9,154,10,11,14,152,10,11,15,151,11,11,11,141,11,11,12,141,11,11,13,141,11,11,14,141,11,11,15,141,12,11,11,141,12,11,12,141,12,11,13,141,12,11,14,141,12,11,15,141,13,11,11,141,13,11,12,141,13,11,13,141,13,11,14,141,13,11,15,141,14,11,11,141,14,11,12,141,14,11,13,141,14,11,14,141,14,11,15,141,15,11,11,141,15,11,12,141,15,11,13,141,15,11,14,141,15,11,15,141,16,11,16,150,17,11,9,143,17,11,17,155,16,12,16,150,13,13,13,67,16,13,16,150,13,14,13,81,16,14,16,150,16,15,16,150,10,16,15,149,11,16,13,141,12,16,11,16,13,16,11,16,14,16,11,16,15,16,13,141,15,16,16,6,16,16,15,155,16,16,16,150,12,17,11,156,13,17,11,143,14,17,11,156,15,17,16,6,16,17,16,150,15,18,16,6,16,18,16,150,13,19,13,67],
  generate(ox, oy, oz, rotation = 0) {
    const S = 27;
    const half = (S - 1) >> 1;
    const v = (((Math.round((Number(rotation) || 0) / 90) % 4) + 4) % 4);
    const out = [];
    const b = this.blocks;
    for (let i = 0; i < b.length; i += 4) {
      const x = b[i];
      const y = b[i + 1];
      const z = b[i + 2];
      const p = b[i + 3];
      let rx = x;
      let rz = z;
      if (v === 1) { rx = S - 1 - z; rz = x; }
      else if (v === 2) { rx = S - 1 - x; rz = S - 1 - z; }
      else if (v === 3) { rx = z; rz = S - 1 - x; }
      out.push({ x: ox + rx - half, y: oy + y, z: oz + rz - half, blockId: this.palette[p][v] });
    }
    return out;
  }
};
AI_BLUEPRINTS.push(JAPANESE_HOUSE_BLUEPRINT);
AI_BLUEPRINTS.push(JAPANESE_HOUSE_INTERIOR);
console.warn("[AiBot] 日式大宅藍圖已掛載：完整 " + JAPANESE_HOUSE_BLUEPRINT.totalBlocks +
  " 格 / 內裝 " + JAPANESE_HOUSE_INTERIOR.totalBlocks + " 格");
// <<< NBT-BLUEPRINT japanese_house_big end
