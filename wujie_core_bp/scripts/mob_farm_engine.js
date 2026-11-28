import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system } = mc;
const { ActionFormData, ModalFormData } = mui;

// ============================================================================
// 🏰 刷怪塔專屬空間折躍與聚怪引流引擎 (Mob Farm Funnel & Resonance Engine)
//
// 解決基岩版嚴苛 Mob Cap 限制（周遭暗處洞穴卡怪導致刷怪塔停產問題）：
// 1. 【生成折躍 (Space Warp)】：刷怪塔 96 格半徑內在洞穴/野外生成之怪物，瞬間折躍傳送入塔內平臺。
// 2. 【洞穴除怪 (Cave Purge)】：定時掃描周邊地下洞穴，清除/吸入卡在盲區的遊蕩怪物，100% 釋放生成上限。
// 3. 【共振注引 (Chamber Spawner)】：當玩家在塔旁掛機時，維持塔內 20~28 隻怪物穩定產出，永不停歇。
// ============================================================================

// 2026-11-18 修正：以前座標寫死在 (-1778, 66, -10759)，塔被收回後引擎還在原地生怪，
// 還把 96 格內（含新放的塔裡）的怪吸到舊位置。現在改成跟著 ENGINE_OWNER 在主世界「最新放的那座塔」走
// （位置來自 instant_house_bp/mob_tower.js 每 10 秒的 ia:tower_sync 廣播）；沒有塔就整個休眠。
const ENGINE_OWNER = globalThis.__WJ.owner;

export const MOB_FARM_CONFIG = {
  center: null,             // 沒有鎖定的塔時為 null（引擎休眠）
  box: null,                // 塔內部邊界 (外牆 x0-9..x0+10, z0-9..z0+10，含下方收集與處決層)
  origin: null,             // { x0, y0, z0, floorY }，floorY = 暗室平臺方塊的 y
  key: "",
  dimensionId: "minecraft:overworld",
  influenceRadius: 96,      // 周圍引流半徑 (格)
  targetCapacity: 24,       // 塔內目標怪物數量
  autoPulseInterval: 40,    // 塔內注怪脈衝頻率 (ticks, 2秒)
  cavePurgeInterval: 100    // 洞穴殘怪排查頻率 (ticks, 5秒)
};

// t = [dimensionId, x, y, z, isAdvanced(1/0), ownerName]，或 null（沒有塔）
function setFarmTarget(t) {
  const key = t ? `${t[1]}_${t[2]}_${t[3]}_${t[4] ? 1 : 0}` : "";
  if (key === MOB_FARM_CONFIG.key) return;
  MOB_FARM_CONFIG.key = key;
  if (!t) {
    MOB_FARM_CONFIG.center = null;
    MOB_FARM_CONFIG.box = null;
    MOB_FARM_CONFIG.origin = null;
    console.warn("[MobFarmEngine] 沒有可鎖定的生怪塔，聚怪引擎休眠");
    return;
  }
  const x0 = t[1], y0 = t[2], z0 = t[3];
  const floorY = y0 + (t[4] ? 24 : 27) + 1;
  MOB_FARM_CONFIG.origin = { x0, y0, z0, floorY };
  MOB_FARM_CONFIG.center = { x: x0, y: floorY + 2, z: z0 };
  MOB_FARM_CONFIG.box = {
    minX: x0 - 9, maxX: x0 + 11,
    minY: y0 - 6, maxY: y0 + 39,
    minZ: z0 - 9, maxZ: z0 + 11
  };
  console.warn(`[MobFarmEngine] 聚怪引擎鎖定生怪塔 (${x0}, ${y0}, ${z0})，暗室平臺 y=${floorY}`);
}

try {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "ia:tower_sync") return;
    try {
      const list = JSON.parse(String(ev.message || "[]"));
      if (!Array.isArray(list)) return;
      let pick = null;
      for (const t of list) {
        if (!Array.isArray(t) || t[0] !== MOB_FARM_CONFIG.dimensionId) continue;
        if (t[5] !== ENGINE_OWNER) continue;
        pick = t; // 清單照放置順序，最後一座 = 最新放的
      }
      setFarmTarget(pick);
    } catch (_) {}
  }, { namespaces: ["ia"] });
} catch (err) {
  console.warn(`[MobFarmEngine] tower_sync 監聽失敗: ${err}`);
}

// 支援的常規敵對怪物品項
export const FARM_HOSTILE_TYPES = [
  "minecraft:zombie",
  "minecraft:skeleton",
  "minecraft:creeper",
  "minecraft:spider",
  "minecraft:witch",
  "minecraft:zombie_villager",
  "minecraft:drowned",
  "minecraft:slime",
  "minecraft:enderman"
];

// 運作狀態與統計計數
let isEngineEnabled = true;
let totalWarpedCount = 0;
let totalPulseSpawnedCount = 0;

/**
 * 判斷座標是否位於刷怪塔建築內部空間
 */
export function isLocationInsideFarm(loc) {
  const b = MOB_FARM_CONFIG.box;
  if (!loc || !b) return false;
  return (
    loc.x >= b.minX &&
    loc.x <= b.maxX &&
    loc.z >= b.minZ &&
    loc.z <= b.maxZ &&
    loc.y >= b.minY &&
    loc.y <= b.maxY
  );
}

/**
 * 取得最佳平臺降落地點 (優先使用偵測到的固體平臺，次之使用預設值)
 */
// 回傳 null = 沒有鎖定的塔，或那一格平臺不在了（塔被拆／區塊沒載入）→ 呼叫端什麼都不做
export function getFarmPlatformDropLocation(dimension) {
  const o = MOB_FARM_CONFIG.origin;
  if (!o || !dimension) return null;
  // 四塊 8x8 平臺上隨機一點（避開邊緣與水道），跟 mob_tower.js 的 getTowerDropLocation 一致
  const qx = Math.random() < 0.5 ? o.x0 - 8 : o.x0 + 2;
  const qz = Math.random() < 0.5 ? o.z0 - 8 : o.z0 + 2;
  const bx = qx + 1 + Math.floor(Math.random() * 6);
  const bz = qz + 1 + Math.floor(Math.random() * 6);
  try {
    const floor = dimension.getBlock({ x: bx, y: o.floorY, z: bz });
    if (!floor || floor.isAir || floor.isLiquid) return null;
    const above = dimension.getBlock({ x: bx, y: o.floorY + 1, z: bz });
    if (!above || !above.isAir) return null;
  } catch (_) {
    return null;
  }
  return { x: bx + 0.5, y: o.floorY + 1, z: bz + 0.5 };
}

/**
 * 隨機挑選生成的怪物類型 (符合原版比例：殭屍/骷髏最多，苦力怕/蜘蛛次之，女巫稀有)
 */
function getRandomHostileType() {
  const pool = [
    "minecraft:zombie",
    "minecraft:zombie",
    "minecraft:zombie",
    "minecraft:skeleton",
    "minecraft:skeleton",
    "minecraft:skeleton",
    "minecraft:creeper",
    "minecraft:creeper",
    "minecraft:spider",
    "minecraft:spider",
    "minecraft:witch"
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 快速重新校準平臺快取
 */
// 現在落點每次都即時檢查，不再快取；這裡只回報平臺上還有幾格可以站（給控制台按鈕用）
export function refreshPlatformCache(dimension) {
  const o = MOB_FARM_CONFIG.origin;
  if (!dimension || !o) return 0;
  let found = 0;
  for (let x = o.x0 - 8; x <= o.x0 + 9; x++) {
    for (let z = o.z0 - 8; z <= o.z0 + 9; z++) {
      try {
        const b = dimension.getBlock({ x, y: o.floorY, z });
        if (b && !b.isAir && !b.isLiquid) found++;
      } catch (_) {}
    }
  }
  return found;
}

// ----------------------------------------------------------------------------
// 1. 【生成折躍 (Space Warp)】：攔截半徑內自然生成怪物並定向折躍入塔
// ----------------------------------------------------------------------------
try {
  if (world.afterEvents?.entitySpawn) {
    world.afterEvents.entitySpawn.subscribe((ev) => {
    if (!isEngineEnabled) return;
    const entity = ev.entity;
    if (!entity || !entity.isValid) return;

    if (!MOB_FARM_CONFIG.center) return;
    if (!FARM_HOSTILE_TYPES.includes(entity.typeId)) return;
    if (entity.dimension.id !== MOB_FARM_CONFIG.dimensionId) return;

    const loc = entity.location;
    const dx = loc.x - MOB_FARM_CONFIG.center.x;
    const dz = loc.z - MOB_FARM_CONFIG.center.z;
    const radiusSq = MOB_FARM_CONFIG.influenceRadius * MOB_FARM_CONFIG.influenceRadius;

    // 不在 96 格半徑內，不干涉
    if (dx * dx + dz * dz > radiusSq) return;

    // 若已經在刷怪塔內部（正常生成），直接放行
    if (isLocationInsideFarm(loc)) return;

    // 若怪物在外部洞穴或地表生成，在下一 tick 折躍至塔內平臺
    system.run(() => {
      try {
        if (!entity.isValid) return;
        const targetPos = getFarmPlatformDropLocation(entity.dimension);
        if (!targetPos) return;
        entity.teleport(targetPos, { dimension: entity.dimension });
        totalWarpedCount++;
      } catch (_) {}
    });
    });
  }
} catch (err) {
  console.warn(`[MobFarmEngine] entitySpawn 監聽失敗: ${err}`);
}

// ----------------------------------------------------------------------------
// 2. 【周邊洞穴除怪定時防卡機制 (Cave Purge)】
// ----------------------------------------------------------------------------
system.runInterval(() => {
  if (!isEngineEnabled || !MOB_FARM_CONFIG.center) return;
  try {
    const dim = world.getDimension(MOB_FARM_CONFIG.dimensionId);
    if (!dim) return;

    // 檢查是否有玩家在刷怪塔 128 格範圍內（若完全沒人在這附近則休眠節省算力）
    const nearbyPlayers = dim.getPlayers({
      location: MOB_FARM_CONFIG.center,
      maxDistance: 128
    });
    if (!nearbyPlayers || nearbyPlayers.length === 0) return;

    // 取得半徑 96 格內的所有怪物實體
    const entities = dim.getEntities({
      location: MOB_FARM_CONFIG.center,
      maxDistance: MOB_FARM_CONFIG.influenceRadius
    });

    for (const mob of entities) {
      if (!mob || !mob.isValid) continue;
      if (!FARM_HOSTILE_TYPES.includes(mob.typeId)) continue;
      if (mob.nameTag && mob.nameTag.trim() !== "") continue; // 保護具備命名牌之怪物

      // 若在塔外洞穴遊蕩，強制吸入塔內平臺，若失敗則移除釋放 Mob Cap
      if (!isLocationInsideFarm(mob.location)) {
        try {
          const targetPos = getFarmPlatformDropLocation(dim);
          if (!targetPos) continue;
          mob.teleport(targetPos, { dimension: dim });
          totalWarpedCount++;
        } catch (_) {}
      }
    }
  } catch (err) {
    console.warn(`[MobFarmEngine] Cave purge error: ${err}`);
  }
}, MOB_FARM_CONFIG.cavePurgeInterval);

// ----------------------------------------------------------------------------
// 3. 【塔內主動共振注引 (Chamber Spawner)】
// ----------------------------------------------------------------------------
system.runInterval(() => {
  if (!isEngineEnabled || !MOB_FARM_CONFIG.center) return;
  try {
    const dim = world.getDimension(MOB_FARM_CONFIG.dimensionId);
    if (!dim) return;

    // 當有玩家在刷怪塔 64 格內（例如站在殺怪點、收集箱或塔內）
    const players = dim.getPlayers({
      location: MOB_FARM_CONFIG.center,
      maxDistance: 64
    });
    if (!players || players.length === 0) return;

    // 統計當前塔內怪物數量
    const allNearby = dim.getEntities({
      location: MOB_FARM_CONFIG.center,
      maxDistance: 24
    });
    const farmMobs = allNearby.filter(
      e => e.isValid && FARM_HOSTILE_TYPES.includes(e.typeId) && isLocationInsideFarm(e.location)
    );

    // 若塔內怪物低於目標數量，平穩注入 2~3 隻
    if (farmMobs.length < MOB_FARM_CONFIG.targetCapacity) {
      const needed = Math.min(3, MOB_FARM_CONFIG.targetCapacity - farmMobs.length);
      for (let i = 0; i < needed; i++) {
        const mobType = getRandomHostileType();
        const spawnPos = getFarmPlatformDropLocation(dim);
        if (!spawnPos) continue;
        try {
          dim.spawnEntity(mobType, spawnPos);
          totalPulseSpawnedCount++;
        } catch (_) {}
      }
    }
  } catch (err) {
    console.warn(`[MobFarmEngine] Chamber pulse spawner error: ${err}`);
  }
}, MOB_FARM_CONFIG.autoPulseInterval);

// ----------------------------------------------------------------------------
// 4. 【玩家控制面板與聊天指令 (UI & Commands)】
// ----------------------------------------------------------------------------
export function openMobFarmEngineMenu(player) {
  if (!player || !player.isValid) return;

  if (!MOB_FARM_CONFIG.center) {
    player.sendMessage("§e[刷怪塔力場] 目前沒有鎖定的生怪塔（塔已收回）。重新放一座生怪塔後約 10 秒會自動鎖定。");
    return;
  }

  const dim = world.getDimension(MOB_FARM_CONFIG.dimensionId);
  let currentFarmMobs = 0;
  if (dim) {
    const allNearby = dim.getEntities({
      location: MOB_FARM_CONFIG.center,
      maxDistance: 24
    });
    currentFarmMobs = allNearby.filter(
      e => e.isValid && FARM_HOSTILE_TYPES.includes(e.typeId) && isLocationInsideFarm(e.location)
    ).length;
  }

  const form = new ActionFormData();
  form.title("§2§l🏰 刷怪塔聚怪引流力場控制台 🏰§r");

  let body = `§f【座標鎖定】§eX: ${MOB_FARM_CONFIG.center.x}, Y: ${MOB_FARM_CONFIG.center.y}, Z: ${MOB_FARM_CONFIG.center.z}§r\n`;
  body += `§f【力場狀態】${isEngineEnabled ? "§a🟢 空間引流力場運行中" : "§c🔴 已暫停運作"}§r\n`;
  body += `§7──────────────────────────\n`;
  body += `§e【核心運作原理】\n`;
  body += `§71. §a空間折躍§7：半徑 ${MOB_FARM_CONFIG.influenceRadius} 格暗處洞穴自然生成之怪物，瞬間折躍入塔。\n`;
  body += `§72. §b洞穴防卡§7：定期清空地下礦坑盲區遊蕩怪物，100％ 釋放伺服器生成配額。\n`;
  body += `§73. §6共振注引§7：玩家在塔旁時，自動維持塔內 ${MOB_FARM_CONFIG.targetCapacity} 隻高密度極速掉落！\n`;
  body += `§7──────────────────────────\n`;
  body += `§f【即時數據監控】\n`;
  body += `§7• 塔內當前怪物數量：§a§l${currentFarmMobs}§r / ${MOB_FARM_CONFIG.targetCapacity} 隻\n`;
  body += `§7• 累計空間折躍引流：§e§l${totalWarpedCount}§r 隻\n`;
  body += `§7• 累計共振主動生成：§6§l${totalPulseSpawnedCount}§r 隻\n`;
  body += `§7──────────────────────────`;
  form.body(body);

  // 按鈕 0: 切換開關
  form.button(
    isEngineEnabled
      ? "§c🔴 暫停聚怪引流力場\n§7(恢復原版慢速隨機生成)"
      : "§a🟢 啟動聚怪引流力場\n§7(立即強制所有怪物定向入塔)",
    isEngineEnabled ? "textures/ui/cancel" : "textures/ui/check"
  );

  // 按鈕 1: 立即手動刷新洞穴
  form.button("§e⚡ 立即執行一次周邊洞穴除怪與聚怪折躍\n§7瞬間清理 96 格內所有盲區洞穴殘怪", "textures/ui/refresh");

  // 按鈕 2: 重新校準平臺
  form.button("§b📐 重新自動校準平臺座標快取\n§7自動偵測並鎖定塔內平臺固體地面", "textures/ui/magnifyingGlass");

  // 按鈕 3: 關閉
  form.button("§8❌ 關閉面板", "textures/ui/arrow_left");

  form.show(player).then(res => {
    if (res.canceled) return;
    const sel = res.selection;

    if (sel === 0) {
      isEngineEnabled = !isEngineEnabled;
      player.sendMessage(
        isEngineEnabled
          ? "§a[刷怪塔力場] 已啟動！附近 96 格內怪物將全部強制定向生成至刷怪塔內！"
          : "§c[刷怪塔力場] 已暫停！"
      );
      try {
        player.playSound(isEngineEnabled ? "random.orb" : "note.bass", { volume: 1.0, pitch: 1.0 });
      } catch (_) {}
      system.runTimeout(() => openMobFarmEngineMenu(player), 2);
      return;
    }

    if (sel === 1) {
      let count = 0;
      if (dim) {
        const entities = dim.getEntities({
          location: MOB_FARM_CONFIG.center,
          maxDistance: MOB_FARM_CONFIG.influenceRadius
        });
        for (const mob of entities) {
          if (!mob || !mob.isValid) continue;
          if (!FARM_HOSTILE_TYPES.includes(mob.typeId)) continue;
          if (mob.nameTag && mob.nameTag.trim() !== "") continue;
          if (!isLocationInsideFarm(mob.location)) {
            try {
              const pos = getFarmPlatformDropLocation(dim);
              if (!pos) continue;
              mob.teleport(pos, { dimension: dim });
              count++;
              totalWarpedCount++;
            } catch (_) {}
          }
        }
      }
      player.sendMessage(`§a[刷怪塔力場] 手動吸入完成！成功將周邊洞穴中 ${count} 隻盲區怪物折躍入塔！`);
      try { player.playSound("random.orb", { volume: 1.0, pitch: 1.2 }); } catch (_) {}
      system.runTimeout(() => openMobFarmEngineMenu(player), 2);
      return;
    }

    if (sel === 2) {
      const n = refreshPlatformCache(dim);
      player.sendMessage(`§a[刷怪塔力場] 平臺檢查完成：目前有 ${n} 格平臺可以生怪。`);
      try { player.playSound("random.orb", { volume: 1.0, pitch: 1.0 }); } catch (_) {}
      system.runTimeout(() => openMobFarmEngineMenu(player), 2);
      return;
    }
  }).catch(err => {
    console.warn(`[MobFarmEngine] openMobFarmEngineMenu error: ${err}`);
  });
}

// 註冊聊天指令
try {
  if (world.beforeEvents?.chatSend) {
    world.beforeEvents.chatSend.subscribe((ev) => {
      const msg = (ev.message || "").trim().toLowerCase();
      const triggers = ["刷怪塔", "聚怪", "刷怪塔增效", "刷怪塔力場", "mobfarm", "/mobfarm", ".mobfarm", "!mobfarm"];
      if (triggers.includes(msg)) {
        ev.cancel = true;
        system.run(() => {
          openMobFarmEngineMenu(ev.sender);
        });
      }
    });
  }
} catch (err) {
  console.warn(`[MobFarmEngine] chatSend registration: ${err}`);
}

// 啟動後不用做事：等 mob_tower.js 的第一次 ia:tower_sync（10 秒內）自動鎖定
