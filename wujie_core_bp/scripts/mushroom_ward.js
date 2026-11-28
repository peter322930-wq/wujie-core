import * as mc from "@minecraft/server";

const { world, system } = mc;

// ============================================================================
// 蘑菇島原版蘑菇 - 100×100 建築守護結界系統 (終極永久穩定版)
//
// 1. 即時啟動 (0秒等待)：
//    - 只要在主世界種下紅蘑菇或棕色蘑菇，結界「立刻生效」！徹底告別 5 分鐘等待！
//    - 瞬間全域消除 100×100 內所有敵對怪物。
// 2. 永久持久化 (跨重啟、跨離線 100% 保留)：
//    - 杜絕區塊卸載誤刪 Bug：遠離基地或伺服器重啟時，結界絕對不會被當成「蘑菇已消失」而誤刪！
//    - 只有玩家親自「空手或工具採集打掉」蘑菇時，結界才會解除。
// 3. 陽光防脫落守護：
//    - 原版蘑菇在日光下若意外彈落，結界核心自動維持鎖定，玩家靠近時自動修復蘑菇方塊。
// 4. 超視覺 10 秒邊界預覽：
//    - 種下時或隨時右鍵蘑菇：18 格沖天天柱、中心光柱、地面導引光軌、綠星邊界全開！
// 5. 便捷指令支援：
//    - 聊天欄輸入 !ward 或 結界：即時查看全服所有結界座標與狀態。
// ============================================================================

let activeWards = [];
// 2026-11-27 owner: wards also work in space (moon / Mars / future planets). Old wards have no dim = overworld.
const WARD_DIM_OK = (id) => id === "minecraft:overworld" || String(id).startsWith("space:");
const wardDim = (w) => w.dim || "minecraft:overworld";
const wardKey = (dimId, loc) => (dimId === "minecraft:overworld" ? "" : dimId.replace(":", "_") + "_") + `${loc.x}_${loc.y}_${loc.z}`;
let isWardsLoaded = false;

// 安全生成粒子
function safeSpawn(dimension, effect, x, y, z) {
  try {
    dimension.spawnParticle(effect, { x, y, z });
  } catch (_) {}
}

// 取得該 XZ 座標的地表高度 (自動適應地形)
function getSurfaceY(dimension, x, z, fallbackY) {
  try {
    const top = dimension.getTopmostBlock({ x, z });
    if (top && top.isValid) {
      const ty = top.location.y;
      if (Math.abs(ty - fallbackY) <= 35) {
        return ty + 1;
      }
    }
  } catch (_) {}
  return fallbackY;
}

// 播放範圍音效
function playSoundNearby(dimension, x, y, z, soundName, volume = 1.0, pitch = 1.0) {
  try {
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id === dimension.id) {
        const dx = p.location.x - x;
        const dz = p.location.z - z;
        if (dx * dx + dz * dz <= 3600) { // 60 格半徑
          p.playSound(soundName, { volume, pitch });
        }
      }
    }
  } catch (_) {}
}

// 2026-11-23 修：一鍵生怪塔內部不受蘑菇結界影響（以前塔旁/塔內種蘑菇，塔裡生的怪也被刪，塔變成像和平模式）
// 塔的位置來自 instant_house_bp/mob_tower.js 每 10 秒的 ia:tower_sync 廣播 [dim,x,y,z,isAdvanced,owner]
let wardTowerList = [];
try {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "ia:tower_sync") return;
    try {
      const list = JSON.parse(String(ev.message || "[]"));
      if (Array.isArray(list)) wardTowerList = list;
    } catch (_) {}
  }, { namespaces: ["ia"] });
} catch (_) {}
function isInsideMobTower(entity) {
  try {
    const loc = entity.location;
    const dimId = entity.dimension.id;
    for (const t of wardTowerList) {
      if (t[0] !== dimId) continue;
      if (loc.y >= t[2] + 1 && loc.y <= t[2] + 36 && Math.abs(loc.x - (t[1] + 0.5)) <= 9.5 && Math.abs(loc.z - (t[3] + 0.5)) <= 9.5) return true;
    }
  } catch (_) {}
  return false;
}

// 判斷是否為敵對怪物
function isMonster(entity) {
  if (!entity || !entity.isValid) return false;
  if (entity.typeId === "minecraft:player") return false;
  if (isInsideMobTower(entity)) return false; // 生怪塔裡的怪不算（結界不刪）
  // 2026-11-27 space: dungeon kings / bosses are never removed by a ward
  if (/_boss$|ember_sentinel|gl_mother|lava_worm_king|tomb_guardian|tide_lord|star_god/.test(entity.typeId)) return false;
  try { if (entity.getTags().some(t => t.startsWith("space_dg:") || t.startsWith("space_lair"))) return false; } catch (_) {}
  if (entity.typeId.startsWith("space:") && /evolved_|gl_(treefyd|spore|rootling|pod|sprout)|ember_sentry|lava_worm/.test(entity.typeId)) return true;

  try {
    if (entity.matches({ families: ["monster"] })) return true;
  } catch (_) {}

  const t = entity.typeId.toLowerCase();
  const safeList = [
    "minecraft:iron_golem", "minecraft:snow_golem", "minecraft:allay",
    "minecraft:villager", "minecraft:wandering_trader", "minecraft:armor_stand",
    "minecraft:item", "ia:", "minecraft:boat", "minecraft:chest_boat"
  ];
  if (safeList.some(k => t.includes(k))) return false;

  const hostileKeywords = [
    "zombie", "skeleton", "creeper", "spider", "enderman", "witch", "slime",
    "phantom", "pillager", "vindicator", "evoker", "ravager", "drowned",
    "husk", "stray", "bogged", "breeze", "silverfish", "endermite", "guardian",
    "warden", "wither", "dragon", "mummy", "pharaoh", "cyclord", "inferno",
    "assalter", "necropser", "golem_astral", "basilisk", "wyvern", "shulk",
    "lurker", "dweller", "hollowmen", "voidcaller", "spectre"
  ];
  return hostileKeywords.some(k => t.includes(k));
}

// 跨行為包廣播同步結界清單 (供 instant_house_bp 攔截一鍵生成建築與超級 TNT 防護使用)
export function broadcastWardsSync() {
  try {
    const data = JSON.stringify(activeWards.map(w => ({
      id: w.id,
      x: w.x,
      y: w.y,
      z: w.z,
      placedTime: w.placedTime,
      mushroomType: w.mushroomType,
      blockTypeId: w.blockTypeId || (w.mushroomType === "紅蘑菇" ? "minecraft:red_mushroom" : "minecraft:brown_mushroom"),
      ownerName: w.ownerName || "建築師",
      dim: wardDim(w)
    })));
    system.sendScriptEvent("ia:sync_wards", data);
  } catch (_) {}
}

// 儲存結界清單至世界動態屬性
export function saveWards() {
  try {
    const data = JSON.stringify(activeWards.map(w => ({
      id: w.id,
      x: w.x,
      y: w.y,
      z: w.z,
      placedTime: w.placedTime,
      mushroomType: w.mushroomType,
      blockTypeId: w.blockTypeId || (w.mushroomType === "紅蘑菇" ? "minecraft:red_mushroom" : "minecraft:brown_mushroom"),
      ownerName: w.ownerName || "建築師",
      dim: wardDim(w)
    })));
    world.setDynamicProperty("ia:mushroom_wards", data);
    broadcastWardsSync();
  } catch (e) {
    console.warn("[MushroomWard save error] " + e);
  }
}

// 載入結界清單 (安全時機點加載)
export function loadWards() {
  try {
    const raw = world.getDynamicProperty("ia:mushroom_wards");
    if (typeof raw === "string" && raw.trim().length > 0) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        activeWards = parsed;
        isWardsLoaded = true;
        broadcastWardsSync();
        console.warn(`[MushroomWard] 成功載入 ${activeWards.length} 個已儲存的建築守護結界。`);
        return;
      }
    }
    isWardsLoaded = true;
    broadcastWardsSync();
  } catch (e) {
    // 伺服器冷啟動時可能尚未就緒，不中斷主執行緒
  }
}

// 監聽其他行為包請求同步結界清單
if (system.afterEvents?.scriptEventReceive) {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id === "ia:request_wards") {
      if (!isWardsLoaded) loadWards();
      broadcastWardsSync();
    }
  });
}

// 生命週期安全加載 (保證世界就緒後必載入)
system.runTimeout(() => {
  loadWards();
}, 2);

system.runTimeout(() => {
  if (!isWardsLoaded || activeWards.length === 0) {
    loadWards();
  } else {
    broadcastWardsSync();
  }
}, 30);

world.afterEvents.playerSpawn.subscribe(() => {
  if (!isWardsLoaded || activeWards.length === 0) {
    loadWards();
  } else {
    broadcastWardsSync();
  }
});

// ----------------------------------------------------------------------------
// 1. 10 秒 100×100 邊界粒子視覺預覽
// ----------------------------------------------------------------------------
export function startBoundaryPreview(dimension, cx, cy, cz, triggerPlayer) {
  const minX = cx - 50;
  const maxX = cx + 50;
  const minZ = cz - 50;
  const maxZ = cz + 50;

  const rawCorners = [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: minX, z: maxZ },
    { x: maxX, z: maxZ }
  ];
  const corners = rawCorners.map(c => ({
    x: c.x,
    y: getSurfaceY(dimension, c.x, c.z, cy),
    z: c.z
  }));

  const perimeterPoints = [];
  for (let x = minX; x <= maxX; x += 3) {
    perimeterPoints.push({ x: x + 0.5, y: getSurfaceY(dimension, x, minZ, cy), z: minZ + 0.5 });
    perimeterPoints.push({ x: x + 0.5, y: getSurfaceY(dimension, x, maxZ, cy), z: maxZ + 0.5 });
  }
  for (let z = minZ + 3; z <= maxZ - 3; z += 3) {
    perimeterPoints.push({ x: minX + 0.5, y: getSurfaceY(dimension, minX, z, cy), z: z + 0.5 });
    perimeterPoints.push({ x: maxX + 0.5, y: getSurfaceY(dimension, maxX, z, cy), z: z + 0.5 });
  }

  const directions = [
    { dx: 1, dz: 0 }, { dx: -1, dz: 0 },
    { dx: 0, dz: 1 }, { dx: 0, dz: -1 },
    { dx: 1, dz: 1 }, { dx: -1, dz: 1 },
    { dx: 1, dz: -1 }, { dx: -1, dz: -1 }
  ];
  const radialGuidePoints = [];
  for (const dir of directions) {
    for (let step = 4; step <= 50; step += 4) {
      const rx = Math.round(cx + dir.dx * step);
      const rz = Math.round(cz + dir.dz * step);
      if (rx >= minX && rx <= maxX && rz >= minZ && rz <= maxZ) {
        radialGuidePoints.push({
          x: rx + 0.5,
          y: getSurfaceY(dimension, rx, rz, cy),
          z: rz + 0.5
        });
      }
    }
  }

  playSoundNearby(dimension, cx, cy, cz, "beacon.activate", 1.0, 1.2);
  playSoundNearby(dimension, cx, cy, cz, "random.orb", 1.0, 1.5);

  let iteration = 0;
  const maxIterations = 20; // 10 秒整

  const previewInterval = system.runInterval(() => {
    iteration++;
    if (iteration > maxIterations) {
      system.clearRun(previewInterval);
      playSoundNearby(dimension, cx, cy, cz, "random.levelup", 0.8, 1.5);
      return;
    }

    const remainingSec = Math.max(1, Math.ceil((maxIterations - iteration + 1) * 0.5));

    try {
      const nearbyPlayers = world.getAllPlayers().filter(p => {
        try {
          return p.dimension.id === dimension.id &&
                 Math.abs(p.location.x - cx) <= 75 &&
                 Math.abs(p.location.z - cz) <= 75;
        } catch (_) { return false; }
      });

      for (const p of nearbyPlayers) {
        try {
          p.onScreenDisplay.setActionBar(
            `§a🍄 守護結界邊界預覽中 (100×100) §f[ 預覽剩餘 §e${remainingSec}§f 秒 | 4角天柱與綠星邊界全開 ]`
          );
        } catch (_) {}
      }
    } catch (_) {}

    // 中心蘑菇天柱
    for (let h = 1; h <= 10; h++) {
      safeSpawn(dimension, "minecraft:endrod", cx + 0.5, cy + h + 0.3, cz + 0.5);
    }
    safeSpawn(dimension, "minecraft:totem_particle", cx + 0.5, cy + 1.2, cz + 0.5);
    safeSpawn(dimension, "minecraft:villager_happy", cx + 0.5, cy + 0.8, cz + 0.5);

    // 四角沖天天柱 (18格高)
    for (const c of corners) {
      for (let h = 0; h <= 18; h += 2) {
        safeSpawn(dimension, "minecraft:endrod", c.x + 0.5, c.y + h, c.z + 0.5);
      }
      safeSpawn(dimension, "minecraft:totem_particle", c.x + 0.5, c.y + 1.0, c.z + 0.5);
      safeSpawn(dimension, "minecraft:totem_particle", c.x + 0.5, c.y + 6.0, c.z + 0.5);

      safeSpawn(dimension, "minecraft:villager_happy", c.x + 1.5, c.y + 0.3, c.z + 0.5);
      safeSpawn(dimension, "minecraft:villager_happy", c.x - 0.5, c.y + 0.3, c.z + 0.5);
      safeSpawn(dimension, "minecraft:villager_happy", c.x + 0.5, c.y + 0.3, c.z + 1.5);
      safeSpawn(dimension, "minecraft:villager_happy", c.x + 0.5, c.y + 0.3, c.z - 0.5);
    }

    // 8 條地面引導光軌
    const pulsePhase = iteration % 4;
    for (let i = 0; i < radialGuidePoints.length; i++) {
      const rp = radialGuidePoints[i];
      if ((i + pulsePhase) % 2 === 0) {
        safeSpawn(dimension, "minecraft:endrod", rp.x, rp.y + 0.4, rp.z);
      } else {
        safeSpawn(dimension, "minecraft:wax_particle", rp.x, rp.y + 0.3, rp.z);
      }
    }

    // 四周 100×100 邊界線 (綠星 Happy Villager)
    for (let i = 0; i < perimeterPoints.length; i++) {
      const pp = perimeterPoints[i];
      safeSpawn(dimension, "minecraft:villager_happy", pp.x, pp.y + 0.3, pp.z);
      if (i % 2 === 0) {
        safeSpawn(dimension, "minecraft:villager_happy", pp.x, pp.y + 1.2, pp.z);
      }
      if (i % 5 === 0) {
        safeSpawn(dimension, "minecraft:endrod", pp.x, pp.y + 0.5, pp.z);
        safeSpawn(dimension, "minecraft:endrod", pp.x, pp.y + 1.8, pp.z);
        safeSpawn(dimension, "minecraft:endrod", pp.x, pp.y + 3.0, pp.z);
      }
    }

    if (iteration % 4 === 0) {
      playSoundNearby(dimension, cx, cy, cz, "chime.amethyst_block", 0.6, 1.2);
    }
  }, 10);
}

// 清除單一結界範圍內所有敵對怪物
function purgeMonstersInWard(dimension, ward) {
  try {
    const entities = dimension.getEntities({
      location: { x: ward.x, y: ward.y, z: ward.z },
      maxDistance: 75
    });
    let count = 0;
    for (const e of entities) {
      if (!isMonster(e)) continue;
      const pos = e.location;
      if (Math.abs(pos.x - ward.x) <= 50 && Math.abs(pos.z - ward.z) <= 50 && Math.abs(pos.y - ward.y) <= 60) {
        e.remove();
        count++;
      }
    }
    return count;
  } catch (_) {
    return 0;
  }
}

// ----------------------------------------------------------------------------
// 2. 監聽玩家放置方塊 (偵測原版紅蘑菇 / 棕色蘑菇 -> 即時啟動結界)
// ----------------------------------------------------------------------------
if (world.afterEvents?.playerPlaceBlock) {
  world.afterEvents.playerPlaceBlock.subscribe((ev) => {
    const block = ev.block;
    const player = ev.player;
    const dim = block.dimension;

    if (!WARD_DIM_OK(dim.id)) return;

    const typeId = block.typeId;
    if (typeId !== "minecraft:red_mushroom" && typeId !== "minecraft:brown_mushroom") return;

    const loc = block.location;
    const wardId = wardKey(dim.id, loc);

    if (activeWards.some(w => w.id === wardId)) return;

    const mushroomName = typeId === "minecraft:red_mushroom" ? "紅蘑菇" : "棕色蘑菇";
    const ward = {
      id: wardId,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      placedTime: Date.now(),
      mushroomType: mushroomName,
      blockTypeId: typeId,
      ownerName: player?.name ?? "建築師",
      dim: dim.id
    };

    activeWards.push(ward);
    saveWards();

    // 1. 瞬間清除 100×100 範圍內的所有怪物 (0 秒等待！)
    const purged = purgeMonstersInWard(dim, ward);

    // 2. 立即開啟 10 秒超視覺邊界預覽
    startBoundaryPreview(dim, loc.x, loc.y, loc.z, player);

    // 3. 全局捷報音效與提示
    try {
      player.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.0 });
    } catch (_) {}

    if (player && player.isValid) {
      player.sendMessage(
        `§a§l==================== 🛡️ 建築守護結界立即啟動 ====================§r\n` +
        `§e您已種植 §6${mushroomName}§e！§b100×100 永久守護結界已即刻生效（免等 5 分鐘）！§r\n` +
        `§a✓ 已瞬間清除範圍內 ${purged} 隻敵對怪物！\n` +
        `§a✓ 永久禁止此 100×100 區域內生怪（跨伺服器重啟永久有效）！\n` +
        `§a✓ 永久禁止此 100×100 區域內生成一鍵建築（速成房子、生怪塔、微型世外桃源、微縮住宅）！\n` +
        `§e• 邊界預覽：已為您開啟 10 秒 4 角 18 格天柱與綠星邊界光效。\n` +
        `§e• 隨時重覽：右鍵點擊蘑菇即可隨時重新開啟 10 秒邊界預覽！\n` +
        `§7※ 若欲拆除結界，直接將蘑菇空手採集打掉即可。§r\n` +
        `§a§l================================================================§r`
      );
    }
  });
}

// ----------------------------------------------------------------------------
// 3. 監聽玩家互動 (右鍵點擊蘑菇隨時重新喚醒 10 秒邊界預覽)
// ----------------------------------------------------------------------------
if (world.afterEvents?.playerInteractWithBlock) {
  world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
    const block = ev.block;
    const player = ev.player;
    if (!block || !player || !player.isValid) return;
    if (!WARD_DIM_OK(block.dimension.id)) return;

    if (block.typeId !== "minecraft:red_mushroom" && block.typeId !== "minecraft:brown_mushroom") return;

    const loc = block.location;
    const wardId = wardKey(block.dimension.id, loc);
    const ward = activeWards.find(w => w.id === wardId);

    if (ward) {
      startBoundaryPreview(block.dimension, loc.x, loc.y, loc.z, player);
      player.sendMessage(`§a§l[守護結界] §6${ward.mushroomType}§a 處於§b永久庇護中§a（100×100 全域禁怪）。已重新為您啟動 10 秒邊界光效預覽！`);
    }
  });
}

// ----------------------------------------------------------------------------
// 4. 監聽玩家破壞方塊 (採集蘑菇才正式拆除結界)
// ----------------------------------------------------------------------------
if (world.afterEvents?.playerBreakBlock) {
  world.afterEvents.playerBreakBlock.subscribe((ev) => {
    const block = ev.block;
    if (!block) return;
    const loc = block.location;
    let wardId = `${loc.x}_${loc.y}_${loc.z}`;
    try { wardId = wardKey(block.dimension.id, loc); } catch (_) {}
    const idx = activeWards.findIndex(w => w.id === wardId);
    if (idx !== -1) {
      const removed = activeWards.splice(idx, 1)[0];
      saveWards();
      world.sendMessage(`§c§l[守護結界] §e位於 §f(X: ${removed.x}, Y: ${removed.y}, Z: ${removed.z})§e 的 §6${removed.mushroomType}§e 已被採集拆除，100×100 守護結界已解除。`);
    }
  });
}

// ----------------------------------------------------------------------------
// 5. 監聽實體生成 (阻止 100×100 結界內任何怪物生成)
// ----------------------------------------------------------------------------
if (world.afterEvents?.entitySpawn) {
  world.afterEvents.entitySpawn.subscribe((ev) => {
    const entity = ev.entity;
    if (!entity || !entity.isValid) return;
    const eDim = entity.dimension.id;
    if (!WARD_DIM_OK(eDim)) return;
    if (!isMonster(entity)) return;

    const pos = entity.location;

    for (const ward of activeWards) {
      if (wardDim(ward) !== eDim) continue;
      if (Math.abs(pos.x - ward.x) <= 50 && Math.abs(pos.z - ward.z) <= 50 && Math.abs(pos.y - ward.y) <= 60) {
        entity.remove();
        break;
      }
    }
  });
}

// ----------------------------------------------------------------------------
// 6. 核心排程循環 (怪物語區清掃 + 陽光防脫落自動復原)
// ----------------------------------------------------------------------------
system.runInterval(() => {
  if (!isWardsLoaded && activeWards.length === 0) {
    loadWards();
  }
  if (activeWards.length === 0) return;

  const players = world.getAllPlayers();
  if (players.length === 0) return;

  for (const ward of activeWards) {
    const wDimId = wardDim(ward);
    let overworld; try { overworld = world.getDimension(wDimId); } catch (_) { continue; }   // (name kept: the ward's own dimension)
    // 優化：若無任何玩家在結界 96 格內，該區域不會刷怪，跳過實體掃描以節省 CPU
    const hasPlayerNear = players.some(p => {
      if (p.dimension.id !== wDimId) return false;
      const dx = p.location.x - ward.x;
      const dz = p.location.z - ward.z;
      return Math.abs(dx) <= 96 && Math.abs(dz) <= 96;
    });
    if (!hasPlayerNear) continue;

    // 1. 每秒清掃範圍內遊蕩進來的怪物 (確保 100x100 零怪物，精確使用 families: ["monster"] 避免拉取動物掉落物)
    try {
      const entities = overworld.getEntities({
        location: { x: ward.x, y: ward.y, z: ward.z },
        maxDistance: 75,
        families: ["monster"]
      });
      for (const e of entities) {
        if (!isMonster(e)) continue;
        const pos = e.location;
        if (Math.abs(pos.x - ward.x) <= 50 && Math.abs(pos.z - ward.z) <= 50 && Math.abs(pos.y - ward.y) <= 60) {
          e.remove();
        }
      }
    } catch (_) {}

    // 2. 陽光與意外脫落修復：只有當玩家在結界核心旁 (15格內) 且蘑菇被日光曬掉時，自動復原方塊
    try {
      let isPlayerNearby = false;
      for (const p of world.getAllPlayers()) {
        if (p.dimension.id === wDimId) {
          const dx = p.location.x - ward.x;
          const dy = p.location.y - ward.y;
          const dz = p.location.z - ward.z;
          if (dx * dx + dy * dy + dz * dz <= 225) { // 15 格內
            isPlayerNearby = true;
            break;
          }
        }
      }

      if (isPlayerNearby) {
        const block = overworld.getBlock({ x: ward.x, y: ward.y, z: ward.z });
        if (block && block.isValid) {
          if (block.typeId === "minecraft:air") {
            const below = overworld.getBlock({ x: ward.x, y: ward.y - 1, z: ward.z });
            if (below && below.isValid && below.typeId !== "minecraft:air") {
              const expected = ward.blockTypeId || "minecraft:red_mushroom";
              try {
                block.setPermutation(mc.BlockPermutation.resolve(expected));
              } catch (_) {}
            }
          }
        }
      }
    } catch (_) {}
  }
}, 20); // 每秒 (20 ticks) 檢查清掃一次

// ----------------------------------------------------------------------------
// 7. 便捷聊天欄指令 (!ward / !結界)
// ----------------------------------------------------------------------------
if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const raw = (ev.message || "").trim();
    const msg = raw.toLowerCase();
    const player = ev.sender;
    if (!player || !player.isValid) return;

    if (msg === "!ward" || msg === "!結界" || msg === "ward" || msg === "結界" || msg === "!wards" || msg === "查詢結界") {
      ev.cancel = true;
      system.run(() => {
        if (activeWards.length === 0) {
          player.sendMessage("§e[守護結界] 目前世界中尚未建立任何結界。在地面種植【紅蘑菇】或【棕色蘑菇】即可立即啟動 100×100 結界！");
          return;
        }

        player.sendMessage(`§a§l==================== 🛡️ 守護結界清單 (${activeWards.length}) ====================§r`);
        const pLoc = player.location;
        for (let i = 0; i < activeWards.length; i++) {
          const w = activeWards[i];
          const dist = Math.round(Math.hypot(pLoc.x - w.x, pLoc.z - w.z));
          const inside = Math.abs(pLoc.x - w.x) <= 50 && Math.abs(pLoc.z - w.z) <= 50;
          const statusText = inside ? "§a[您正位於此結界防護中]§r" : `§7(距離: ${dist} 格)§r`;

          player.sendMessage(`§e#${i + 1} §6${w.mushroomType}§f (X: §e${w.x}§f, Y: §e${w.y}§f, Z: §e${w.z}§f) ${statusText}`);
        }
        player.sendMessage(`§7輸入 §f!ward preview§7 可重新預覽最近的結界邊界，輸入 §f!ward remove§7 可站在蘑菇旁進行拆除。§r`);
        player.sendMessage(`§a§l=============================================================§r`);
      });
    } else if (msg === "!ward preview" || msg === "!結界預覽" || msg === "!ward 預覽") {
      ev.cancel = true;
      system.run(() => {
        if (activeWards.length === 0) {
          player.sendMessage("§c目前世界中沒有任何結界！");
          return;
        }
        const pLoc = player.location;
        let nearest = activeWards[0];
        let minDist = Math.hypot(pLoc.x - nearest.x, pLoc.z - nearest.z);
        for (const w of activeWards) {
          const d = Math.hypot(pLoc.x - w.x, pLoc.z - w.z);
          if (d < minDist) {
            minDist = d;
            nearest = w;
          }
        }
        startBoundaryPreview(player.dimension, nearest.x, nearest.y, nearest.z, player);
        player.sendMessage(`§a已為您重新啟動最近的結界 §6(X: ${nearest.x}, Y: ${nearest.y}, Z: ${nearest.z})§a 的 10 秒視覺光效預覽！`);
      });
    } else if (msg === "!ward remove" || msg === "!結界拆除" || msg === "!ward 拆除") {
      ev.cancel = true;
      system.run(() => {
        const pLoc = player.location;
        const idx = activeWards.findIndex(w => Math.hypot(pLoc.x - w.x, pLoc.z - w.z) <= 5);
        if (idx === -1) {
          player.sendMessage("§c請走到要拆除的蘑菇 5 格範圍內再輸入此指令。");
          return;
        }
        const removed = activeWards.splice(idx, 1)[0];
        saveWards();
        player.sendMessage(`§c§l[守護結界] §e位於 §f(X: ${removed.x}, Y: ${removed.y}, Z: ${removed.z})§e 的守護結界已手動拆除。`);
      });
    }
  });
}

// ----------------------------------------------------------------------------
// 6. 結界全方位防 TNT 與爆炸破壞系統 (100% Anti-Explosion Protection)
// ----------------------------------------------------------------------------
export function isPositionInsideAnyWard(x, z, y = null, dimId = "minecraft:overworld") {
  for (const w of activeWards) {
    if (wardDim(w) !== dimId) continue;
    if (Math.abs(x - w.x) <= 50 && Math.abs(z - w.z) <= 50) {
      return true;
    }
  }
  return false;
}

export function findOverlappingWard(minX, maxX, minZ, maxZ, dimId = "minecraft:overworld") {
  for (const w of activeWards) {
    if (wardDim(w) !== dimId) continue;
    const wMinX = w.x - 50;
    const wMaxX = w.x + 50;
    const wMinZ = w.z - 50;
    const wMaxZ = w.z + 50;
    if (maxX >= wMinX && minX <= wMaxX && maxZ >= wMinZ && minZ <= wMaxZ) {
      return w;
    }
  }
  return null;
}

// 除錯/診斷用：回傳目前生效的結界中心座標（不影響原有行為）
export function getActiveWardsDebug() {
  if (!isWardsLoaded) {
    try { loadWards(); } catch (_) {}
  }
  return activeWards.map(w => ({ x: w.x, y: w.y, z: w.z, dim: w.dim || "minecraft:overworld" }));
}

if (world.beforeEvents?.explosion) {
  world.beforeEvents.explosion.subscribe((ev) => {
    const dim = ev.dimension;
    if (!WARD_DIM_OK(dim.id)) return;

    // 1. 若爆炸源（點燃的 TNT、苦力怕、TNT礦車等）位於結界內，直接完全取消爆炸
    if (ev.source && ev.source.location) {
      const loc = ev.source.location;
      if (isPositionInsideAnyWard(loc.x, loc.z, loc.y, dim.id)) {
        ev.cancel = true;
        try {
          dim.spawnParticle("minecraft:totem_particle", loc);
          dim.playSound("item.shield.block", loc, { volume: 2.0, pitch: 1.0 });
        } catch (_) {}
        world.sendMessage("§e🛡️ [守護結界] 結界範圍內禁止 TNT/敵對爆炸！已被 100×100 守護結界瞬間化解！");
        return;
      }
    }

    // 2. 若爆炸發生於結界外，但波及範圍包含結界內方塊，將結界內方塊全部移出破壞名單
    try {
      const impacted = ev.getImpactedBlocks();
      if (impacted && impacted.length > 0) {
        const safeImpacted = impacted.filter(b => {
          const l = b.location;
          return !isPositionInsideAnyWard(l.x, l.z, l.y, dim.id);
        });
        if (safeImpacted.length !== impacted.length) {
          ev.setImpactedBlocks(safeImpacted);
          try {
            const firstProtected = impacted.find(b => isPositionInsideAnyWard(b.location.x, b.location.z, b.location.y, dim.id));
            if (firstProtected) {
              dim.spawnParticle("minecraft:villager_happy", firstProtected.location);
              dim.playSound("item.shield.block", firstProtected.location, { volume: 1.5, pitch: 1.2 });
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  });
}

console.warn("[MushroomWard] 蘑菇島原版蘑菇 100x100 建築守護結界系統 (含全方位防 TNT 爆炸破壞) 已啟動。");

// ============================================================================
// 出生點防爆（2026-11-06 使用者要求）
// 以世界出生點所在區塊為中心、往外各 20 個區塊（41x41 區塊、約 656x656 格；2026-11-06 由 9 加大到 20）內，
// 苦力怕、TNT、TNT 礦車的爆炸一律無效（不破壞方塊、不傷人）；
// 爆炸源在範圍外但波及到範圍內 → 範圍內的方塊從破壞清單移除。
// （放在這個檔案尾端而不是新檔案：/reload 不會載入新增的腳本檔，正式服不能重開）
// ============================================================================
const SPAWN_GUARD_RADIUS_CHUNKS = 20;
const SPAWN_GUARD_TYPES = /^minecraft:(creeper|tnt|tnt_minecart)$/;
let spawnGuardNoticeAt = 0;

export function isInSpawnGuard(x, z) {
  const s = mc.world.getDefaultSpawnLocation();
  return Math.abs(Math.floor(x / 16) - Math.floor(s.x / 16)) <= SPAWN_GUARD_RADIUS_CHUNKS &&
    Math.abs(Math.floor(z / 16) - Math.floor(s.z / 16)) <= SPAWN_GUARD_RADIUS_CHUNKS;
}

if (mc.world.beforeEvents?.explosion) {
  mc.world.beforeEvents.explosion.subscribe((ev) => {
    if (ev.dimension.id !== "minecraft:overworld") return;
    let typeId = "";
    let loc = null;
    try { typeId = ev.source?.typeId || ""; loc = ev.source?.location || null; } catch (_) {}
    if (!SPAWN_GUARD_TYPES.test(typeId)) return;
    if (loc && isInSpawnGuard(loc.x, loc.z)) {
      ev.cancel = true;
      const dim = ev.dimension;
      const now = Date.now();
      const p = { x: loc.x, y: loc.y, z: loc.z };
      mc.system.run(() => {
        try {
          dim.spawnParticle("minecraft:totem_particle", p);
          dim.playSound("item.shield.block", p, { volume: 2.0, pitch: 1.0 });
        } catch (_) {}
        if (now - spawnGuardNoticeAt > 15000) {
          spawnGuardNoticeAt = now;
          const what = typeId.includes("creeper") ? "苦力怕" : "TNT";
          try { mc.world.sendMessage(`§e🛡️ [出生點防爆] 出生點附近 20 個區塊內禁止${what}爆炸，已化解！`); } catch (_) {}
        }
      });
      return;
    }
    try {
      const impacted = ev.getImpactedBlocks();
      if (impacted && impacted.length) {
        const safe = impacted.filter((b) => !isInSpawnGuard(b.location.x, b.location.z));
        if (safe.length !== impacted.length) ev.setImpactedBlocks(safe);
      }
    } catch (_) {}
  });
  console.warn(`[SpawnGuard] 出生點防爆已啟動：出生點區塊 ±${SPAWN_GUARD_RADIUS_CHUNKS} 區塊內禁止苦力怕/TNT 爆炸。`);
}

// 2026-11-23 console debug: list all mushroom wards (scriptevent ia:ward_list)
if (system.afterEvents?.scriptEventReceive) {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "ia:ward_list") return;
    try {
      console.warn(`[MushroomWard] ${activeWards.length} wards`);
      for (const w of activeWards) console.warn(`[MushroomWard] ward ${w.x},${w.y},${w.z} ${w.mushroomType} owner=${w.ownerName} placed=${new Date(w.placedTime || 0).toISOString()}`);
    } catch (e) { console.warn("[MushroomWard] list error " + e); }
  });
}
