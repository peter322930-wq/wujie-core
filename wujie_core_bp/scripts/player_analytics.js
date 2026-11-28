import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system, EquipmentSlot } = mc;
const { ActionFormData } = mui;

// ============================================================================
// 📊 玩家行為紀錄、在線活躍度與反作弊監控系統 (Player Analytics Engine v2.1)
//
// - 每小時統計：挖掘 / 放置 / 擊殺 / 死亡 / 經驗 / 在線與掛機時間
// - 生涯統計：總在線時數、登入場次、平均每場時長、秒退、活躍時段、里程碑
// - 反作弊：超頻挖掘、超速移動、稀有資源暴增、經驗暴增（管理員豁免、傳送豁免）
// - 每小時整點輸出 [TELEGRAM_HOURLY_REPORT] JSON，由 start_server_with_gemini.ps1 轉發到 Telegram
//
// v2.1 修正：
// - @minecraft/server 2.x 的 playerJoin 事件沒有 player 物件，舊版登入處理從未執行，
//   導致總在線時數暴增、登入場次永遠是 1、在線玩家被標成離線。改用 playerSpawn(initialSpawn)。
// - 在線時數改由 5 秒取樣累加，伺服器當機或重啟也不會遺失或灌水。
// - 啟動時載入所有已存檔玩家，長期未上線判斷才有效。
// - 每日統計只保留 31 天，避免 Dynamic Property 超過大小上限而存檔失敗。
// ============================================================================

const TAIWAN_OFFSET_MS = 8 * 60 * 60 * 1000;
const DYNAMIC_PROP_PREFIX = "analytics_p_";
const DATA_VERSION = 2;
const TICK_SEC = 5;
const AFK_TIMEOUT_MS = 90 * 1000; // 90 秒無任何位移、視角轉動或互動判定為掛機
const QUICK_DC_SEC = 60; // 少於 60 秒離線視為秒退
const INACTIVE_DAYS = 3;
const DAILY_KEEP_DAYS = 31;

export function isPlayerAdmin(name) {
  if (!name) return false;
  const clean = String(name).toLowerCase().replace(/\s+/g, "");
  // 精確比對，避免任何暱稱含 主人 的帳號被當成管理員而豁免紀錄
  return clean === globalThis.__WJ.owner || clean === globalThis.__WJ.owner;
}

// 繁體中文方塊名稱映射表
const BLOCK_NAMES = {
  "minecraft:stone": "石頭",
  "minecraft:cobblestone": "鵝卵石",
  "minecraft:deepslate": "深板岩",
  "minecraft:cobbled_deepslate": "深層碎石",
  "minecraft:dirt": "泥土",
  "minecraft:grass_block": "草地方塊",
  "minecraft:short_grass": "矮草",
  "minecraft:tall_grass": "高草",
  "minecraft:fern": "蕨",
  "minecraft:sand": "沙子",
  "minecraft:gravel": "沙礫",
  "minecraft:netherrack": "地獄石",
  "minecraft:end_stone": "終界石",
  "minecraft:coal_ore": "煤礦石",
  "minecraft:deepslate_coal_ore": "深層煤礦石",
  "minecraft:iron_ore": "鐵礦石",
  "minecraft:deepslate_iron_ore": "深層鐵礦石",
  "minecraft:copper_ore": "銅礦石",
  "minecraft:deepslate_copper_ore": "深層銅礦石",
  "minecraft:gold_ore": "金礦石",
  "minecraft:deepslate_gold_ore": "深層金礦石",
  "minecraft:nether_gold_ore": "地獄金礦石",
  "minecraft:quartz_ore": "地獄石英礦石",
  "minecraft:redstone_ore": "紅石礦石",
  "minecraft:lit_redstone_ore": "發光的紅石礦石",
  "minecraft:deepslate_redstone_ore": "深層紅石礦石",
  "minecraft:lit_deepslate_redstone_ore": "發光的深層紅石礦石",
  "minecraft:lapis_ore": "青金石礦石",
  "minecraft:deepslate_lapis_ore": "深層青金石礦石",
  "minecraft:diamond_ore": "鑽石礦石",
  "minecraft:deepslate_diamond_ore": "深層鑽石礦石",
  "minecraft:emerald_ore": "綠寶石礦石",
  "minecraft:deepslate_emerald_ore": "深層綠寶石礦石",
  "minecraft:ancient_debris": "遠古遺骸",
  "minecraft:obsidian": "黑曜石",
  "minecraft:crying_obsidian": "哭泣黑曜石",
  "minecraft:oak_log": "橡木原木",
  "minecraft:spruce_log": "杉木原木",
  "minecraft:birch_log": "樺木原木",
  "minecraft:jungle_log": "叢林木原木",
  "minecraft:acacia_log": "相思木原木",
  "minecraft:dark_oak_log": "黑橡木原木",
  "minecraft:mangrove_log": "紅樹木原木",
  "minecraft:cherry_log": "櫻花木原木",
  "minecraft:oak_leaves": "橡樹樹葉",
  "minecraft:oak_planks": "橡木材",
  "minecraft:glass": "玻璃",
  "minecraft:tuff": "凝灰岩",
  "minecraft:calcite": "方解石",
  "minecraft:andesite": "安山岩",
  "minecraft:diorite": "閃長岩",
  "minecraft:granite": "花崗岩",
  "minecraft:sandstone": "砂岩",
  "minecraft:basalt": "玄武岩",
  "minecraft:blackstone": "黑石",
  "minecraft:sculk": "幽匿塊",
  "minecraft:clay": "黏土塊",
  "minecraft:soul_sand": "靈魂沙",
  "minecraft:soul_soil": "靈魂土",
  "minecraft:glowstone": "螢石",
  "minecraft:ice": "冰",
  "minecraft:packed_ice": "浮冰",
  "minecraft:blue_ice": "藍冰",
  "minecraft:snow": "雪",
  "minecraft:snow_layer": "雪片",
  "minecraft:snow_block": "雪塊",
  "minecraft:torch": "火把",
  "minecraft:farmland": "耕地",
  "minecraft:wheat": "小麥",
  "minecraft:carrots": "胡蘿蔔",
  "minecraft:potatoes": "馬鈴薯"
};

// 繁體中文實體名稱映射表
const ENTITY_NAMES = {
  "minecraft:zombie": "殭屍",
  "minecraft:zombie_villager": "殭屍村民",
  "minecraft:skeleton": "骷髏",
  "minecraft:creeper": "苦力怕",
  "minecraft:spider": "蜘蛛",
  "minecraft:cave_spider": "洞穴蜘蛛",
  "minecraft:enderman": "終界使者",
  "minecraft:witch": "女巫",
  "minecraft:slime": "史萊姆",
  "minecraft:magma_cube": "岩漿立方怪",
  "minecraft:blaze": "烈焰使者",
  "minecraft:ghast": "地獄幽靈",
  "minecraft:wither_skeleton": "凋零骷髏",
  "minecraft:zombie_pigman": "殭屍化豬布林",
  "minecraft:zombified_piglin": "殭屍化豬布林",
  "minecraft:piglin": "豬布林",
  "minecraft:piglin_brute": "野蠻豬布林",
  "minecraft:hoglin": "豬布獸",
  "minecraft:zoglin": "殭屍化豬布獸",
  "minecraft:drowned": "沉屍",
  "minecraft:husk": "屍殼",
  "minecraft:stray": "流浪者",
  "minecraft:phantom": "夜魅",
  "minecraft:pillager": "掠奪者",
  "minecraft:vindicator": "衛道士",
  "minecraft:evoker": "喚魔者",
  "minecraft:ravager": "劫掠獸",
  "minecraft:guardian": "深海守衛",
  "minecraft:elder_guardian": "遠古深海守衛",
  "minecraft:shulker": "界伏蚌",
  "minecraft:silverfish": "蠹魚",
  "minecraft:endermite": "終界蟎",
  "minecraft:breeze": "旋風人",
  "minecraft:bogged": "沼骸",
  "minecraft:cow": "牛",
  "minecraft:pig": "豬",
  "minecraft:sheep": "羊",
  "minecraft:chicken": "雞",
  "minecraft:ender_dragon": "終界龍",
  "minecraft:wither": "凋零怪",
  "minecraft:warden": "伏守者 (Warden)"
};

// 無對照表時去掉命名空間顯示，例如 block:voidstone_bricks -> voidstone bricks
function prettifyId(id) {
  const i = id.indexOf(":");
  return (i >= 0 ? id.slice(i + 1) : id).replace(/_/g, " ");
}

function formatBlockName(typeId) {
  if (!typeId) return "未知方塊";
  const id = typeId.includes(":") ? typeId : "minecraft:" + typeId;
  return BLOCK_NAMES[id] || prettifyId(id);
}

function formatEntityName(typeId) {
  if (!typeId) return "未知生物";
  const id = typeId.includes(":") ? typeId : "minecraft:" + typeId;
  return ENTITY_NAMES[id] || prettifyId(id);
}

const pad = (n, w = 2) => String(n).padStart(w, "0");

function formatTimeTW(ms) {
  if (!ms || ms <= 0) return "尚無紀錄";
  const d = new Date(ms + TAIWAN_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function formatDateTW(ms) {
  if (!ms || ms <= 0) return "未知日期";
  const d = new Date(ms + TAIWAN_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const remS = s % 60;
  if (h > 0) return `${h}小時${m}分`;
  if (m > 0) return `${m}分${remS}秒`;
  return `${remS}秒`;
}

function pct(part, total) {
  return total > 0 ? ((part / total) * 100).toFixed(1) : "0.0";
}

// 只保留最近 N 天，避免動態屬性字串無限成長
function pruneDaily(map) {
  if (!map || typeof map !== "object") return {};
  const keys = Object.keys(map).sort();
  if (keys.length <= DAILY_KEEP_DAYS) return map;
  const out = {};
  for (const k of keys.slice(-DAILY_KEEP_DAYS)) out[k] = map[k];
  return out;
}

// ----------------------------------------------------------------------------
// 玩家資料儲存庫 (In-Memory 快取 + 動態屬性持久化)
// ----------------------------------------------------------------------------
const playerDataMap = new Map();

function newHourBucket(now) {
  return {
    startTime: now,
    blocksMined: 0,
    minedBlocksMap: {},
    blocksPlaced: 0,
    placedBlocksMap: {},
    mobsKilled: 0,
    mobsKilledMap: {},
    deaths: 0,
    xpLevelsGained: 0,
    activeSeconds: 0,
    afkSeconds: 0,
    anomalies: [],
    rareItemsGained: { diamond: 0, ancient_debris: 0 }
  };
}

function newRuntime(now) {
  return {
    sessionActive: false, // 本次腳本執行期間是否已開始計算這次連線
    lastActionTime: now,
    lastLocation: null,
    lastDimensionId: "",
    lastViewDir: null,
    lastBreakTimestamps: [],
    lastSpeedCheckTime: now,
    teleportCooldownUntil: now + 5000,
    lastRecordedLevel: undefined,
    isAfk: false,
    anomalyCooldown: {}
  };
}

function createNewPlayerData(name) {
  const now = Date.now();
  return {
    dataVersion: DATA_VERSION,
    name: name,
    firstJoinTime: now,
    joinDateStr: formatDateTW(now),
    lastOnlineTime: now,
    isOnline: false,
    sessionStartTime: now,
    totalSessions: 0,
    completedSessions: 0,
    completedSessionSec: 0,
    quickDisconnects: 0,
    totalPlaytimeSec: 0,
    activePlaytimeSec: 0,
    afkPlaytimeSec: 0,
    totalBlocksMined: 0,
    totalBlocksPlaced: 0,
    totalMobsKilled: 0,
    totalDeaths: 0,
    dailyPlaytime: {},
    dailyBlocksMined: {},
    dailyBlocksPlaced: {},
    hourlyDistribution: new Array(24).fill(0),
    recentSessions: [],
    deathRecords: [],
    milestones: {
      firstDiamond: null,
      firstNether: null,
      firstEnd: null,
      firstDragonKill: null,
      firstWitherKill: null,
      firstElytra: null,
      firstLevel30: null
    },
    currentHour: newHourBucket(now),
    runtime: newRuntime(now)
  };
}

function normalizeLoadedData(parsed, name) {
  const now = Date.now();
  parsed.name = parsed.name || name;

  // v1 → v2：舊版登入事件從未觸發，總在線時數 / 登入場次 / 每日時數 / 連線紀錄都是錯的。
  // 活躍 + 掛機秒數是 5 秒取樣累加的，數值正確，用它重建總在線時數。
  if ((parsed.dataVersion || 1) < 2) {
    parsed.totalPlaytimeSec = (parsed.activePlaytimeSec || 0) + (parsed.afkPlaytimeSec || 0);
    parsed.dailyPlaytime = {};
    parsed.recentSessions = [];
    parsed.totalSessions = 0;
    parsed.completedSessions = 0;
    parsed.completedSessionSec = 0;
    parsed.quickDisconnects = 0;
    parsed.dataVersion = DATA_VERSION;
  }

  parsed.totalSessions = parsed.totalSessions || 0;
  parsed.completedSessions = parsed.completedSessions || 0;
  parsed.completedSessionSec = parsed.completedSessionSec || 0;
  parsed.quickDisconnects = parsed.quickDisconnects || 0;
  parsed.totalPlaytimeSec = parsed.totalPlaytimeSec || 0;
  parsed.activePlaytimeSec = parsed.activePlaytimeSec || 0;
  parsed.afkPlaytimeSec = parsed.afkPlaytimeSec || 0;
  parsed.totalBlocksMined = parsed.totalBlocksMined || 0;
  parsed.totalBlocksPlaced = parsed.totalBlocksPlaced || 0;
  parsed.totalMobsKilled = parsed.totalMobsKilled || 0;
  parsed.totalDeaths = parsed.totalDeaths || 0;
  parsed.dailyPlaytime = pruneDaily(parsed.dailyPlaytime);
  parsed.dailyBlocksMined = pruneDaily(parsed.dailyBlocksMined);
  parsed.dailyBlocksPlaced = pruneDaily(parsed.dailyBlocksPlaced);
  if (!Array.isArray(parsed.hourlyDistribution) || parsed.hourlyDistribution.length !== 24) {
    parsed.hourlyDistribution = new Array(24).fill(0);
  }
  parsed.recentSessions = Array.isArray(parsed.recentSessions) ? parsed.recentSessions : [];
  parsed.deathRecords = Array.isArray(parsed.deathRecords) ? parsed.deathRecords : [];
  parsed.milestones = parsed.milestones || {};

  // 補齊本小時欄位（舊資料可能缺 deaths 等新欄位）
  parsed.currentHour = Object.assign(newHourBucket(now), parsed.currentHour || {});
  parsed.currentHour.rareItemsGained = Object.assign({ diamond: 0, ancient_debris: 0 }, parsed.currentHour.rareItemsGained || {});

  // 上線狀態一律由實際在線檢查決定（伺服器當機時不會有離線事件，存檔可能殘留 isOnline=true）
  parsed.isOnline = false;
  parsed.runtime = newRuntime(now);
  return parsed;
}

function loadPlayerData(name) {
  try {
    const raw = world.getDynamicProperty(`${DYNAMIC_PROP_PREFIX}${name}`);
    if (typeof raw === "string" && raw.length > 0) {
      return normalizeLoadedData(JSON.parse(raw), name);
    }
  } catch (err) {
    console.warn(`[Analytics] Failed to load data for ${name}: ${err}`);
  }
  return createNewPlayerData(name);
}

function savePlayerData(name) {
  const data = playerDataMap.get(name);
  if (!data) return;
  try {
    const clone = Object.assign({}, data);
    delete clone.runtime;
    world.setDynamicProperty(`${DYNAMIC_PROP_PREFIX}${name}`, JSON.stringify(clone));
  } catch (err) {
    console.warn(`[Analytics] Failed to save dynamic property for ${name}: ${err}`);
  }
}

function getOrInitPlayerData(name) {
  if (!playerDataMap.has(name)) {
    playerDataMap.set(name, loadPlayerData(name));
  }
  return playerDataMap.get(name);
}

// 啟動時載入所有已存檔玩家，讓報表能列出離線玩家與長期未上線警示
function loadAllStoredPlayers() {
  try {
    const ids = world.getDynamicPropertyIds ? world.getDynamicPropertyIds() : [];
    for (const id of ids) {
      if (id.startsWith(DYNAMIC_PROP_PREFIX)) {
        getOrInitPlayerData(id.slice(DYNAMIC_PROP_PREFIX.length));
      }
    }
  } catch (err) {
    console.warn(`[Analytics] Failed to enumerate stored players: ${err}`);
  }
}

// 開始一次連線紀錄。countSession=false 用在腳本重新載入時接續已在線玩家，不重複計算場次。
function startSession(data, player, now, countSession) {
  const rt = data.runtime;
  rt.sessionActive = true;
  data.isOnline = true;
  data.sessionStartTime = now;
  data.lastOnlineTime = now;
  if (countSession) data.totalSessions = (data.totalSessions || 0) + 1;
  rt.lastActionTime = now;
  rt.lastLocation = player ? Object.assign({}, player.location) : null;
  rt.lastDimensionId = player?.dimension?.id || "";
  rt.lastSpeedCheckTime = now;
  rt.teleportCooldownUntil = now + 10000;
  rt.lastRecordedLevel = player ? (player.level || 0) : undefined;
}

// ----------------------------------------------------------------------------
// 異常行為記錄 (管理員完全豁免；同類警報 60 秒內只記一次，避免報表洗版)
// ----------------------------------------------------------------------------
function logPlayerAnomaly(data, type, detail, riskLevel = "MEDIUM") {
  if (isPlayerAdmin(data.name)) return;
  const now = Date.now();
  const cd = data.runtime.anomalyCooldown;
  if (cd[type] && now - cd[type] < 60000) return;
  cd[type] = now;
  const list = data.currentHour.anomalies;
  list.push({ time: now, timeStr: formatTimeTW(now).slice(11), type, detail, risk: riskLevel });
  if (list.length > 10) list.splice(0, list.length - 10);
  console.warn(`[AntiCheat Alert] 玩家 ${data.name} 觸發異常偵測 [${type}]: ${detail} (風險等級: ${riskLevel})`);
}

// ----------------------------------------------------------------------------
// 事件監聽
// ----------------------------------------------------------------------------

// 1. 玩家進入伺服器（2.x 的 playerJoin 沒有 player 物件，改用首次生成事件）
if (world.afterEvents?.playerSpawn) {
  world.afterEvents.playerSpawn.subscribe((ev) => {
    const p = ev.player;
    if (!p || !p.isValid) return;
    const data = getOrInitPlayerData(p.name);
    const now = Date.now();
    if (ev.initialSpawn) {
      startSession(data, p, now, true);
      savePlayerData(p.name);
    } else {
      // 死亡重生：給位移保護，不算速度作弊
      data.runtime.teleportCooldownUntil = now + 15000;
      data.runtime.lastLocation = null;
    }
  });
}

// 2. 玩家離開伺服器
if (world.afterEvents?.playerLeave) {
  world.afterEvents.playerLeave.subscribe((ev) => {
    const name = ev.playerName;
    if (!name) return;
    const data = getOrInitPlayerData(name);
    const now = Date.now();
    data.isOnline = false;
    data.lastOnlineTime = now;

    if (data.runtime.sessionActive) {
      data.runtime.sessionActive = false;
      const durationSec = Math.max(1, Math.round((now - (data.sessionStartTime || now)) / 1000));
      data.completedSessions = (data.completedSessions || 0) + 1;
      data.completedSessionSec = (data.completedSessionSec || 0) + durationSec;
      const quickDc = durationSec < QUICK_DC_SEC;
      if (quickDc) data.quickDisconnects = (data.quickDisconnects || 0) + 1;
      data.recentSessions.unshift({ loginTime: data.sessionStartTime, logoutTime: now, durationSec, quickDc });
      if (data.recentSessions.length > 5) data.recentSessions.length = 5;
    }
    savePlayerData(name);
  });
}

// 3. 方塊破壞
if (world.afterEvents?.playerBreakBlock) {
  world.afterEvents.playerBreakBlock.subscribe((ev) => {
    const p = ev.player;
    if (!p || !p.isValid) return;
    const data = getOrInitPlayerData(p.name);
    const ch = data.currentHour;
    const now = Date.now();
    data.runtime.lastActionTime = now;

    const blockType = ev.brokenBlockPermutation?.type?.id || "unknown";
    data.totalBlocksMined++;
    ch.blocksMined++;
    ch.minedBlocksMap[blockType] = (ch.minedBlocksMap[blockType] || 0) + 1;

    const today = formatDateTW(now);
    data.dailyBlocksMined[today] = (data.dailyBlocksMined[today] || 0) + 1;

    if (blockType.includes("diamond_ore")) {
      ch.rareItemsGained.diamond++;
      if (!data.milestones.firstDiamond) data.milestones.firstDiamond = now;
      if (ch.rareItemsGained.diamond >= 20) {
        logPlayerAnomaly(data, "RARE_RESOURCE_SURGE", `單小時內開採 ${ch.rareItemsGained.diamond} 顆鑽石礦石`, "MEDIUM");
      }
    }
    if (blockType.includes("ancient_debris")) {
      ch.rareItemsGained.ancient_debris++;
      if (ch.rareItemsGained.ancient_debris >= 10) {
        logPlayerAnomaly(data, "RARE_RESOURCE_SURGE", `單小時內開採 ${ch.rareItemsGained.ancient_debris} 個遠古遺骸`, "HIGH");
      }
    }

    // 超頻挖掘 (> 15 格/秒)
    if (!isPlayerAdmin(p.name)) {
      const ts = data.runtime.lastBreakTimestamps.filter((t) => now - t <= 1000);
      ts.push(now);
      data.runtime.lastBreakTimestamps = ts;
      if (ts.length > 15) {
        logPlayerAnomaly(data, "FAST_MINING_ALERT", `1 秒內破壞 ${ts.length} 格方塊 (異常快速挖掘)`, "HIGH");
      }
    }
  });
}

// 4. 方塊放置
if (world.afterEvents?.playerPlaceBlock) {
  world.afterEvents.playerPlaceBlock.subscribe((ev) => {
    const p = ev.player;
    if (!p || !p.isValid) return;
    const data = getOrInitPlayerData(p.name);
    const ch = data.currentHour;
    const now = Date.now();
    data.runtime.lastActionTime = now;

    const blockType = ev.block?.typeId || "unknown";
    data.totalBlocksPlaced++;
    ch.blocksPlaced++;
    ch.placedBlocksMap[blockType] = (ch.placedBlocksMap[blockType] || 0) + 1;

    const today = formatDateTW(now);
    data.dailyBlocksPlaced[today] = (data.dailyBlocksPlaced[today] || 0) + 1;
  });
}

// 5. 生物死亡（擊殺統計、Boss 里程碑、玩家死亡紀錄）
if (world.afterEvents?.entityDie) {
  world.afterEvents.entityDie.subscribe((ev) => {
    const dead = ev.deadEntity;
    const src = ev.damageSource;
    const now = Date.now();
    if (!dead) return;

    let deadType = "unknown";
    let deadName = null;
    try {
      deadType = dead.typeId || "unknown";
      if (deadType === "minecraft:player") deadName = dead.name;
    } catch (_) {}

    const killer = src?.damagingEntity;
    let killerName = null;
    try {
      if (killer && killer.typeId === "minecraft:player") killerName = killer.name;
    } catch (_) {}

    if (killerName) {
      const data = getOrInitPlayerData(killerName);
      const ch = data.currentHour;
      data.runtime.lastActionTime = now;
      data.totalMobsKilled++;
      ch.mobsKilled++;
      ch.mobsKilledMap[deadType] = (ch.mobsKilledMap[deadType] || 0) + 1;
      if (deadType === "minecraft:ender_dragon" && !data.milestones.firstDragonKill) data.milestones.firstDragonKill = now;
      if (deadType === "minecraft:wither" && !data.milestones.firstWitherKill) data.milestones.firstWitherKill = now;
    }

    if (deadName) {
      const data = getOrInitPlayerData(deadName);
      data.runtime.teleportCooldownUntil = now + 15000;
      data.totalDeaths++;
      data.currentHour.deaths++;
      let dim = "overworld";
      try { dim = dead.dimension?.id || dim; } catch (_) {}
      data.deathRecords.unshift({
        time: now,
        dim,
        cause: src?.cause || "unknown",
        killer: killerName || (killer ? formatEntityName(killer.typeId) : null)
      });
      if (data.deathRecords.length > 5) data.deathRecords.length = 5;
    }
  });
}

// 6. 維度切換（地獄門、終界門、縮小房子、地球等傳送保護）
if (world.afterEvents?.playerDimensionChange) {
  world.afterEvents.playerDimensionChange.subscribe((ev) => {
    const p = ev.player;
    if (!p || !p.isValid) return;
    const data = getOrInitPlayerData(p.name);
    const now = Date.now();
    const toDim = ev.toDimension?.id || "";
    data.runtime.lastActionTime = now;
    data.runtime.teleportCooldownUntil = now + 15000;
    data.runtime.lastLocation = null;
    data.runtime.lastDimensionId = toDim;
    if (toDim.includes("nether") && !data.milestones.firstNether) data.milestones.firstNether = now;
    if (toDim.includes("the_end") && !data.milestones.firstEnd) data.milestones.firstEnd = now;
  });
}

// 7. 聊天（算活躍）
if (world.afterEvents?.chatSend) {
  world.afterEvents.chatSend.subscribe((ev) => {
    const sender = ev.sender;
    if (sender && sender.name) {
      getOrInitPlayerData(sender.name).runtime.lastActionTime = Date.now();
    }
  });
}

// ----------------------------------------------------------------------------
// 5 秒取樣：在線時數、AFK 辨識、速度檢查、經驗、鞘翅里程碑、時段分佈
// ----------------------------------------------------------------------------
system.runInterval(() => {
  const now = Date.now();
  const today = formatDateTW(now);
  const curHourSlot = new Date(now + TAIWAN_OFFSET_MS).getUTCHours();

  for (const player of world.getAllPlayers()) {
    if (!player || !player.isValid) continue;
    const data = getOrInitPlayerData(player.name);
    const rt = data.runtime;

    // 腳本重新載入（/reload 或伺服器重啟後玩家已在線）時接續連線，不重複算場次
    if (!rt.sessionActive) startSession(data, player, now, false);
    data.isOnline = true;
    data.lastOnlineTime = now;

    const curLoc = player.location;
    const curView = player.getViewDirection();
    const curDimId = player.dimension?.id || "overworld";
    let moved = false;

    if (rt.lastDimensionId && rt.lastDimensionId !== curDimId) {
      rt.lastDimensionId = curDimId;
      rt.lastLocation = Object.assign({}, curLoc);
      rt.teleportCooldownUntil = now + 15000;
      rt.lastSpeedCheckTime = now;
      moved = true;
    } else if (rt.lastLocation) {
      const dist = Math.hypot(curLoc.x - rt.lastLocation.x, curLoc.y - rt.lastLocation.y, curLoc.z - rt.lastLocation.z);
      if (dist > 0.1) moved = true;
      const inTeleportCooldown = rt.teleportCooldownUntil && now < rt.teleportCooldownUntil;

      // 5 秒內位移 > 30 格不可能是正常跑步，視為傳送或門戶穿越
      if (!(dist > 30 || inTeleportCooldown)) {
        const timeDeltaSec = (now - rt.lastSpeedCheckTime) / 1000;
        if (timeDeltaSec >= 4 && timeDeltaSec <= 7) {
          const horizSpeed = Math.hypot(curLoc.x - rt.lastLocation.x, curLoc.z - rt.lastLocation.z) / timeDeltaSec;
          if (horizSpeed > 16 && !player.isGliding && !isPlayerAdmin(player.name)) {
            logPlayerAnomaly(data, "HIGH_SPEED_ALERT", `水平移速達 ${horizSpeed.toFixed(1)} 格/秒 (疑似超速外掛)`, "HIGH");
          }
        }
      }
      rt.lastLocation = Object.assign({}, curLoc);
      rt.lastSpeedCheckTime = now;
    } else {
      rt.lastLocation = Object.assign({}, curLoc);
      rt.lastDimensionId = curDimId;
      rt.lastSpeedCheckTime = now;
    }

    if (rt.lastViewDir && (Math.abs(curView.x - rt.lastViewDir.x) > 0.05 || Math.abs(curView.y - rt.lastViewDir.y) > 0.05)) {
      moved = true;
    }
    rt.lastViewDir = Object.assign({}, curView);

    if (moved || player.isSneaking || player.isSprinting || player.isSwimming || player.isGliding) {
      rt.lastActionTime = now;
    }

    // 在線時數（取樣累加，當機也不會灌水）
    data.totalPlaytimeSec += TICK_SEC;
    data.dailyPlaytime[today] = (data.dailyPlaytime[today] || 0) + TICK_SEC;

    rt.isAfk = (now - rt.lastActionTime) > AFK_TIMEOUT_MS;
    if (rt.isAfk) {
      data.afkPlaytimeSec += TICK_SEC;
      data.currentHour.afkSeconds += TICK_SEC;
    } else {
      data.activePlaytimeSec += TICK_SEC;
      data.currentHour.activeSeconds += TICK_SEC;
      data.hourlyDistribution[curHourSlot] = (data.hourlyDistribution[curHourSlot] || 0) + TICK_SEC;
    }

    // 經驗等級
    const curLevel = player.level || 0;
    if (rt.lastRecordedLevel === undefined) rt.lastRecordedLevel = curLevel;
    if (curLevel > rt.lastRecordedLevel) {
      data.currentHour.xpLevelsGained += curLevel - rt.lastRecordedLevel;
      if (data.currentHour.xpLevelsGained > 30) {
        logPlayerAnomaly(data, "XP_SURGE_ALERT", `單小時內暴增 ${data.currentHour.xpLevelsGained} 等級經驗值`, "HIGH");
      }
    }
    rt.lastRecordedLevel = curLevel;

    if (curLevel >= 30 && !data.milestones.firstLevel30) data.milestones.firstLevel30 = now;

    try {
      const equippable = player.getComponent("minecraft:equippable");
      const chest = equippable?.getEquipment(EquipmentSlot?.Chest ?? "Chest");
      if (chest?.typeId === "minecraft:elytra" && !data.milestones.firstElytra) data.milestones.firstElytra = now;
    } catch (_) {}
  }
}, 20 * TICK_SEC);

// 每 2 分鐘存檔在線玩家（離線玩家在離線事件時已存）
system.runInterval(() => {
  for (const [name, data] of playerDataMap) {
    if (data.isOnline) savePlayerData(name);
  }
}, 20 * 120);

// ----------------------------------------------------------------------------
// 報表產生（每小時整點 & 手動抽查）
// ----------------------------------------------------------------------------
function topN(map, n, nameFn) {
  return Object.entries(map || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id, count]) => ({ id, name: nameFn(id), count }));
}

function buildPlayerReport(name, data, now) {
  const ch = data.currentHour;
  const hourOnlineSec = (ch.activeSeconds || 0) + (ch.afkSeconds || 0);
  const daysSinceOnline = data.isOnline ? 0 : (now - (data.lastOnlineTime || now)) / 86400000;
  const anomalies = isPlayerAdmin(name) ? [] : (ch.anomalies || []);
  const hadActivity = data.isOnline || hourOnlineSec > 0 || ch.blocksMined > 0 || ch.blocksPlaced > 0 ||
    ch.mobsKilled > 0 || ch.deaths > 0 || anomalies.length > 0;

  const base = {
    name,
    isAdmin: isPlayerAdmin(name),
    isOnline: !!data.isOnline,
    active: hadActivity,
    lastOnlineTimeStr: formatTimeTW(data.lastOnlineTime),
    daysSinceOnline: daysSinceOnline.toFixed(1),
    isInactiveLongTerm: !data.isOnline && daysSinceOnline >= INACTIVE_DAYS
  };
  // 本小時沒上線也沒動作的玩家只送精簡資料，避免報表被離線玩家塞滿
  if (!hadActivity) return base;

  const totalMined = ch.blocksMined || 0;
  const top3Mined = topN(ch.minedBlocksMap, 3, formatBlockName).map((t) => Object.assign(t, { pct: pct(t.count, totalMined) }));
  const top3Sum = top3Mined.reduce((s, t) => s + t.count, 0);
  const otherMinedCount = Math.max(0, totalMined - top3Sum);

  const lifetimeOnline = (data.activePlaytimeSec || 0) + (data.afkPlaytimeSec || 0);
  const avgSessionSec = data.completedSessions > 0 ? data.completedSessionSec / data.completedSessions : 0;

  let peakHour = -1;
  let peakSeconds = 0;
  data.hourlyDistribution.forEach((sec, h) => {
    if (sec > peakSeconds) { peakSeconds = sec; peakHour = h; }
  });

  const m = data.milestones;
  return Object.assign(base, {
    firstJoinTimeStr: formatTimeTW(data.firstJoinTime),
    joinDateStr: data.joinDateStr || formatDateTW(data.firstJoinTime),
    sessionStartStr: data.isOnline ? formatTimeTW(data.sessionStartTime).slice(11, 16) : "",
    currentSessionStr: data.isOnline ? formatDuration((now - data.sessionStartTime) / 1000) : "",
    totalSessions: data.totalSessions || 0,
    quickDisconnects: data.quickDisconnects || 0,
    avgSessionDurationStr: avgSessionSec > 0 ? formatDuration(avgSessionSec) : "資料累積中",
    peakHourStr: peakHour >= 0 ? `${pad(peakHour)}:00 ~ ${pad((peakHour + 1) % 24)}:00` : "資料累積中",
    lifetimePlaytimeStr: formatDuration(data.totalPlaytimeSec || 0),
    todayPlaytimeStr: formatDuration(data.dailyPlaytime[formatDateTW(now)] || 0),
    lifetimeActivePct: lifetimeOnline > 0 ? pct(data.activePlaytimeSec || 0, lifetimeOnline) : "0.0",
    totalLifetimeBlocksMined: data.totalBlocksMined || 0,
    totalLifetimeBlocksPlaced: data.totalBlocksPlaced || 0,
    totalLifetimeMobsKilled: data.totalMobsKilled || 0,
    totalLifetimeDeaths: data.totalDeaths || 0,
    hourOnlineTimeStr: formatDuration(hourOnlineSec),
    hourBlocksMined: totalMined,
    top3Mined,
    otherMinedCount,
    otherMinedPct: pct(otherMinedCount, totalMined),
    hourBlocksPlaced: ch.blocksPlaced || 0,
    top3Placed: topN(ch.placedBlocksMap, 3, formatBlockName),
    hourMobsKilled: ch.mobsKilled || 0,
    top3Killed: topN(ch.mobsKilledMap, 3, formatEntityName),
    hourDeaths: ch.deaths || 0,
    hourXpGained: ch.xpLevelsGained || 0,
    hourActiveTimeStr: formatDuration(ch.activeSeconds || 0),
    hourAfkTimeStr: formatDuration(ch.afkSeconds || 0),
    hourActivePct: pct(ch.activeSeconds || 0, hourOnlineSec),
    hourAfkPct: pct(ch.afkSeconds || 0, hourOnlineSec),
    milestones: {
      firstDiamond: formatTimeTW(m.firstDiamond),
      firstNether: formatTimeTW(m.firstNether),
      firstEnd: formatTimeTW(m.firstEnd),
      firstDragonKill: formatTimeTW(m.firstDragonKill),
      firstWitherKill: formatTimeTW(m.firstWitherKill),
      firstElytra: formatTimeTW(m.firstElytra),
      firstLevel30: formatTimeTW(m.firstLevel30)
    },
    anomalies
  });
}

export function generateHourlyReport(isManual = false) {
  const now = Date.now();
  const dTw = new Date(now + TAIWAN_OFFSET_MS);
  const playersReport = [];
  const totals = { mined: 0, placed: 0, killed: 0, deaths: 0, anomalies: 0, activePlayers: 0 };

  for (const [name, data] of playerDataMap) {
    const rep = buildPlayerReport(name, data, now);
    playersReport.push(rep);
    if (rep.active) {
      totals.activePlayers++;
      totals.mined += rep.hourBlocksMined || 0;
      totals.placed += rep.hourBlocksPlaced || 0;
      totals.killed += rep.hourMobsKilled || 0;
      totals.deaths += rep.hourDeaths || 0;
      totals.anomalies += (rep.anomalies || []).length;
    }

    // 只有整點結算才重置本小時數據；手動抽查不清空
    if (!isManual && rep.active) {
      data.currentHour = newHourBucket(now);
      savePlayerData(name);
    }
  }

  // 在線 → 本小時有活動 → 離線（依最後上線時間），排序讓重要的放前面
  playersReport.sort((a, b) =>
    (b.isOnline - a.isOnline) || (b.active - a.active) || String(b.lastOnlineTimeStr).localeCompare(String(a.lastOnlineTimeStr)));

  const startHour = isManual ? dTw.getUTCHours() : (dTw.getUTCHours() + 23) % 24;
  const payload = {
    version: 2,
    reportType: isManual ? "MANUAL_TRIGGER" : "HOURLY_AUTO",
    date: formatDateTW(isManual ? now : now - 3600000),
    // 整點報表統計的是「上一個小時」，例如 08:00 發出的報表涵蓋 07:00~08:00
    timeSlot: isManual
      ? `${pad(dTw.getUTCHours())}:00 ~ 現在 ${pad(dTw.getUTCHours())}:${pad(dTw.getUTCMinutes())} (UTC+8)`
      : `${pad(startHour)}:00 ~ ${pad(dTw.getUTCHours())}:00 (UTC+8)`,
    timestamp: now,
    onlineCount: world.getAllPlayers().length,
    totalTrackedPlayers: playerDataMap.size,
    totals,
    players: playersReport
  };

  console.warn("[TELEGRAM_HOURLY_REPORT] " + JSON.stringify(payload));
  return payload;
}

// ----------------------------------------------------------------------------
// 每小時整點排程（每 30 秒檢查是否跨過整點）
// ----------------------------------------------------------------------------
let lastCheckedHour = new Date(Date.now() + TAIWAN_OFFSET_MS).getUTCHours();

system.runInterval(() => {
  const currentHour = new Date(Date.now() + TAIWAN_OFFSET_MS).getUTCHours();
  if (currentHour !== lastCheckedHour) {
    lastCheckedHour = currentHour;
    try {
      generateHourlyReport(false);
    } catch (err) {
      console.warn(`[Analytics] Hourly report failed: ${err}`);
    }
  }
}, 20 * 30);

// ----------------------------------------------------------------------------
// 遊戲內管理員 UI
// ----------------------------------------------------------------------------
export function openPlayerAnalyticsMenu(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§l§b📊 玩家即時行為與數據分析");

  const online = world.getAllPlayers();
  let body = "§e伺服器即時玩家行為紀錄與監控狀態：§r\n";
  body += `§7• 目前在線玩家：§a${online.length}§7 人 | 累計追蹤玩家：§a${playerDataMap.size}§7 人\n`;
  body += `§7• Telegram 自動推播：§b每小時整點自動發送\n`;
  body += `§7• 機器人名稱：§e@<你的 Telegram 機器人>\n\n`;

  if (online.length > 0) {
    const now = Date.now();
    body += "§a【在線玩家本小時活動與生涯累積】§r\n";
    for (const p of online) {
      const data = getOrInitPlayerData(p.name);
      const ch = data.currentHour;
      const onlineSec = (ch.activeSeconds || 0) + (ch.afkSeconds || 0);
      body += `§6👤 ${p.name}§r${data.runtime.isAfk ? " §7(掛機中)" : ""}:\n`;
      body += `  ⏱️ 本次在線：§e${formatDuration((now - data.sessionStartTime) / 1000)}§r | 今日：§e${formatDuration(data.dailyPlaytime[formatDateTW(now)] || 0)}§r\n`;
      body += `  🚶 本小時活躍：§e${pct(ch.activeSeconds || 0, onlineSec)}%§r\n`;
      body += `  ⛏️ 挖礦：本小時 §e${ch.blocksMined}§r 格 (總計: §a${data.totalBlocksMined}§r 格)\n`;
      body += `  🧱 建造：本小時 §e${ch.blocksPlaced}§r 格 (總計: §a${data.totalBlocksPlaced}§r 格)\n`;
      body += `  ⚔️ 殺怪：本小時 §e${ch.mobsKilled}§r 隻 (總計: §a${data.totalMobsKilled}§r 隻)\n`;
      body += `  💀 死亡：本小時 §e${ch.deaths}§r 次 | ✨ 升等：+§a${ch.xpLevelsGained}§r\n`;
    }
  } else {
    body += "§7目前伺服器無玩家在線。\n";
  }

  form.body(body);
  form.button("§6🚀 即刻生成並推播報表至 Telegram (不重置本小時累計)", "textures/ui/send_icon");
  form.button("§b🔄 重新整理數據", "textures/ui/refresh");
  form.button("§8⬅ 返回管理選單", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === 0) {
      generateHourlyReport(true);
      player.sendMessage("§a[分析系統] 已即刻生成數據報告並觸發 Telegram 機器人推播！(本小時累計持續累積)");
    } else if (res.selection === 1) {
      system.runTimeout(() => openPlayerAnalyticsMenu(player), 2);
    }
  }).catch((err) => {
    console.warn("[Analytics Menu Error] " + err);
  });
}

// 控制台或外部觸發：scriptevent ia:report
if (system.afterEvents?.scriptEventReceive) {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id === "ia:report" || ev.id === "admin:report") {
      generateHourlyReport(true);
    }
  });
}

// 世界載入後才能讀動態屬性
system.run(() => {
  loadAllStoredPlayers();
  console.warn(`[Analytics] 📊 玩家行為紀錄 v2.1 已啟動，載入 ${playerDataMap.size} 位玩家紀錄 (Telegram 每小時推播)`);
});
