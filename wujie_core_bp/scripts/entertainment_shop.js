// ============================================================================
// 🎭 付費娛樂特許專欄 ｜ 全球交易所專門店 (Entertainment Shop)
// 功能：
//   1. 🌦️ 氣象掌控之術：消耗 50,000 金幣改變身邊 9 個區塊天氣與特殊天候 20 分鐘（100% 回流國庫）
//      - 🌤️ 常規氣象：晴空萬里、綿綿細雨、狂暴雷雨、嚴冬暴風雪
//      - 🌌 特殊天氣事件：極光仙境、猩紅血月、璀璨流星雨、迷霧幽谷、荒漠沙塵暴、奧術魔法風暴、永恆黃昏
//      - 🎭 趣味氣象：TNT慶典雨、歡樂史萊姆雨、安全閃電秀、許願星星雨、反重力風暴、祥瑞彩虹天
//   2. 📖 附身之書：10 分鐘 / 20 分鐘 生物操控娛樂道具（100% 回流國庫）
// ============================================================================
import { world, system, WeatherType } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { POSSESSION_BOOKS, createPossessionBook } from "./possession_engine.js";

const WEATHER_PRICE = 50000;
const WEATHER_DURATION_MS = 20 * 60 * 1000; // 20 分鐘
const WEATHER_MAINTAIN_MS = 10 * 1000;      // 領域內有玩家時，每 10 秒重新套用天氣/時間
const PRODUCTS = [10, 20];

// Script API 2.x 已移除 runCommandAsync，改用原生 API（失敗時退回同步 runCommand）
function applyWeather(dim, kind) {
  if (!dim || dim.id !== "minecraft:overworld") return;
  const map = { clear: "Clear", rain: "Rain", thunder: "Thunder" };
  const key = map[kind] || "Clear";
  try {
    dim.setWeather(WeatherType ? WeatherType[key] : key, 6000);
    return;
  } catch (_) {}
  try { dim.runCommand("weather " + kind + " 6000"); } catch (_) {}
}

// 2026-11-10 修：setTimeOfDay／time set 在 Bedrock 只會往前走 —— 現在已經過了目標時間，就會跳到「隔天」。
// 天氣每 10 秒重套一次 → 每 10 秒過一天，樂透（以遊戲天數開獎）變成每 50 秒開一期。
// 改成：在「同一天」內設定絕對時間（不跨日）；已經很接近目標就不動。
function applyTime(dim, t) {
  if (!dim || dim.id !== "minecraft:overworld") return;
  try {
    const now = world.getTimeOfDay();
    if (Math.abs(now - t) <= 600) return; // 差不到 30 秒就不重設
    if (typeof world.setAbsoluteTime === "function") {
      const abs = world.getAbsoluteTime();
      const dayStart = abs - (abs % 24000);
      world.setAbsoluteTime(dayStart + t);
      return;
    }
  } catch (_) {}
  // 沒有 setAbsoluteTime 時退回原本做法（會跨日，但至少差距小時不重設）
  try { world.setTimeOfDay(t); return; } catch (_) {}
  try { dim.runCommand("time set " + t); } catch (_) {}
}

// 粒子／音效失敗不可中斷整個天氣特效
function safeDim(dim) {
  return {
    id: dim.id,
    spawnParticle(p, l) { try { dim.spawnParticle(p, l); } catch (_) {} },
    playSound(s, l, o) { try { dim.playSound(s, l, o); } catch (_) {} }
  };
}

function inBox(box, loc) {
  return loc.x >= box.minX && loc.x < box.maxX && loc.z >= box.minZ && loc.z < box.maxZ;
}

function fmt(n) {
  return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function getDimensionName(dimId) {
  if (dimId === "minecraft:overworld") return "主世界 (Overworld)";
  if (dimId === "minecraft:nether") return "地獄 (The Nether)";
  if (dimId === "minecraft:the_end") return "終界 (The End)";
  return dimId;
}

// ============================================================================
// 🌦️ 全服 17 種氣象與特殊天氣事件完整名冊 (Weather Definitions)
// ============================================================================
export const WEATHER_TYPES = {
  // --------------------------------------------------------------------------
  // 1. 常規自然氣象 (Vanilla & Dimension Weathers)
  // --------------------------------------------------------------------------
  clear: {
    id: "clear",
    category: "nature",
    name: "☀️ 晴空萬里 (Clear Sky)",
    icon: "textures/items/clock_item",
    desc: "驅散所有烏雲陰霾，喚醒萬里無雲的明媚晴空與溫暖微風。",
    onStart(dim) {
      applyWeather(dim, "clear");
    },
    tick(dim, loc) {
      if (Math.random() < 0.3) {
        dim.spawnParticle("minecraft:totem_particle", {
          x: loc.x + (Math.random() - 0.5) * 36,
          y: loc.y + 2 + Math.random() * 8,
          z: loc.z + (Math.random() - 0.5) * 36
        });
      }
    }
  },
  rain: {
    id: "rain",
    category: "nature",
    name: "🌧️ 綿綿細雨 (Gentle Rain)",
    icon: "textures/items/bucket_water",
    desc: "召喚豐沛雨季，水氣滋潤大地，洗滌周圍 9 個區塊。",
    onStart(dim) {
      applyWeather(dim, "rain");
    },
    tick(dim, loc) {
      for (let i = 0; i < 4; i++) {
        dim.spawnParticle("minecraft:water_splash_particle", {
          x: loc.x + (Math.random() - 0.5) * 44,
          y: loc.y + 2 + Math.random() * 6,
          z: loc.z + (Math.random() - 0.5) * 44
        });
      }
    }
  },
  thunder: {
    id: "thunder",
    category: "nature",
    name: "⛈️ 狂暴雷雨 (Thunderstorm)",
    icon: "textures/items/trident",
    desc: "沉鬱雷雲壓頂，暴雨如注，電光在烏雲間不斷游走閃爍。",
    onStart(dim) {
      applyWeather(dim, "thunder");
    },
    tick(dim, loc) {
      for (let i = 0; i < 3; i++) {
        dim.spawnParticle("minecraft:electric_spark_particle", {
          x: loc.x + (Math.random() - 0.5) * 40,
          y: loc.y + 2 + Math.random() * 10,
          z: loc.z + (Math.random() - 0.5) * 40
        });
      }
    }
  },
  snow: {
    id: "snow",
    category: "nature",
    name: "❄️ 嚴冬暴風雪 (Blizzard)",
    icon: "textures/items/snowball",
    desc: "北風呼嘯而過，鵝毛大雪紛飛，寒冰霜華籠罩 9 個區塊領域。",
    // 原版「下雨」在溫暖生態域只會是雨，所以改為：停雨 + 濃密雪花 + 地面逐漸積雪（結束時清除）
    onStart(dim) {
      applyWeather(dim, "clear");
    },
    tick(dim, loc) {
      for (let i = 0; i < 24; i++) {
        dim.spawnParticle("minecraft:snowflake_particle", {
          x: loc.x + (Math.random() - 0.5) * 24,
          y: loc.y + 2 + Math.random() * 10,
          z: loc.z + (Math.random() - 0.5) * 24
        });
      }
      for (let i = 0; i < 8; i++) {
        dim.spawnParticle("minecraft:snowflake_particle", {
          x: loc.x + (Math.random() - 0.5) * 46,
          y: loc.y + 5 + Math.random() * 14,
          z: loc.z + (Math.random() - 0.5) * 46
        });
      }
    },
    groundTick(dim, zone) {
      snowCoverTick(dim, zone, 10);
    }
  },

  // --------------------------------------------------------------------------
  // 2. 特殊天氣事件 (Special Weather Events)
  // --------------------------------------------------------------------------
  aurora: {
    id: "aurora",
    category: "special",
    name: "🌌 極光仙境 (Aurora Borealis)",
    icon: "textures/items/amethyst_shard",
    desc: "夜空中浮現翠綠、湛藍與絳紫色的璀璨極光帷幕，如夢似幻。",
    onStart(dim) {
      applyWeather(dim, "clear");
      applyTime(dim, 16000);
    },
    tick(dim, loc) {
      for (let i = 0; i < 5; i++) {
        const offX = (Math.random() - 0.5) * 48;
        const offZ = (Math.random() - 0.5) * 48;
        const highY = loc.y + 14 + Math.sin((Date.now() / 800) + offX * 0.1) * 4;
        const pType = Math.random() < 0.6 ? "minecraft:totem_particle" : "minecraft:portal_reverse_particle";
        dim.spawnParticle(pType, { x: loc.x + offX, y: highY, z: loc.z + offZ });
      }
    }
  },
  blood_moon: {
    id: "blood_moon",
    category: "special",
    name: "🩸 猩紅血月 (Blood Moon)",
    icon: "textures/items/redstone_dust",
    desc: "蒼穹被鮮血染透，赤紅煞氣瀰漫四野，伴隨淒厲低沉之怨鳴。",
    onStart(dim) {
      applyWeather(dim, "clear");
      applyTime(dim, 18000);
    },
    tick(dim, loc) {
      for (let i = 0; i < 6; i++) {
        dim.spawnParticle("minecraft:redstone_ore_dust_particle", {
          x: loc.x + (Math.random() - 0.5) * 45,
          y: loc.y + Math.random() * 5,
          z: loc.z + (Math.random() - 0.5) * 45
        });
      }
      if (Math.random() < 0.08) {
        try {
          dim.playSound("mob.wither.ambient", loc, { volume: 0.6, pitch: 0.6 });
        } catch (_) {}
      }
    }
  },
  meteor: {
    id: "meteor",
    category: "special",
    name: "🌠 璀璨流星雨 (Meteor Shower)",
    icon: "textures/items/amethyst_shard",
    desc: "億萬流星撕裂天際傾瀉而下，燃燒出華麗焰尾與遙遠的破空音爆。",
    onStart(dim) {
      applyWeather(dim, "clear");
      applyTime(dim, 16000);
    },
    tick(dim, loc) {
      if (Math.random() < 0.7) {
        const startX = loc.x + (Math.random() - 0.5) * 40;
        const startZ = loc.z + (Math.random() - 0.5) * 40;
        const startY = loc.y + 22 + Math.random() * 8;
        for (let step = 0; step < 4; step++) {
          dim.spawnParticle("minecraft:basic_flame_particle", {
            x: startX - step * 1.5,
            y: startY - step * 2.2,
            z: startZ + step * 1.5
          });
        }
        dim.spawnParticle("minecraft:basic_crit_particle", { x: startX, y: startY, z: startZ });
        if (Math.random() < 0.25) {
          try {
            dim.playSound("random.explode", { x: startX, y: startY - 8, z: startZ }, { volume: 0.25, pitch: 1.8 });
          } catch (_) {}
        }
      }
    }
  },
  dense_fog: {
    id: "dense_fog",
    category: "special",
    name: "🌫️ 迷霧幽谷 (Dense Fog)",
    icon: "textures/items/spider_eye",
    desc: "濃得化不開的灰白晨霧籠罩大地，視野驟縮，山川若隱若現。",
    onStart(dim) {},
    tick(dim, loc) {
      for (let i = 0; i < 7; i++) {
        dim.spawnParticle("minecraft:campfire_smoke_particle", {
          x: loc.x + (Math.random() - 0.5) * 46,
          y: loc.y + Math.random() * 3.5,
          z: loc.z + (Math.random() - 0.5) * 46
        });
      }
    }
  },
  sandstorm: {
    id: "sandstorm",
    category: "special",
    name: "🏜️ 荒漠沙塵暴 (Sandstorm)",
    icon: "textures/items/gunpowder",
    desc: "滔天狂風卷起萬丈黃沙，飛沙走石，天地間只剩咆哮呼嘯風聲。",
    onStart(dim) {},
    tick(dim, loc) {
      for (let i = 0; i < 7; i++) {
        dim.spawnParticle("minecraft:falling_dust_sand_particle", {
          x: loc.x + (Math.random() - 0.5) * 45,
          y: loc.y + Math.random() * 8,
          z: loc.z + (Math.random() - 0.5) * 45
        });
      }
    }
  },
  magic_storm: {
    id: "magic_storm",
    category: "special",
    name: "🔮 奧術魔法風暴 (Magic Storm)",
    icon: "textures/items/book_enchanted",
    desc: "天地間靈氣暴湧，紫色秘法符文與空間裂隙旋轉升騰，共振回響。",
    onStart(dim) {},
    tick(dim, loc) {
      for (let i = 0; i < 5; i++) {
        const offX = (Math.random() - 0.5) * 40;
        const offZ = (Math.random() - 0.5) * 40;
        dim.spawnParticle("minecraft:portal_reverse_particle", {
          x: loc.x + offX,
          y: loc.y + 1 + Math.random() * 8,
          z: loc.z + offZ
        });
      }
      if (Math.random() < 0.15) {
        try {
          dim.playSound("portal.travel", loc, { volume: 0.5, pitch: 1.4 });
        } catch (_) {}
      }
    }
  },
  eternal_sunset: {
    id: "eternal_sunset",
    category: "special",
    name: "🌅 永恆黃昏 (Eternal Sunset)",
    icon: "textures/items/glowstone_dust",
    desc: "時間於日落時分徹底定格，壯美橘紅晚霞長存 20 分鐘，寧靜祥和。",
    onStart(dim) {
      applyWeather(dim, "clear");
      applyTime(dim, 12500);
    },
    tick(dim, loc) {
      if (dim.id === "minecraft:overworld" && Math.random() < 0.1) {
        
      }
      if (Math.random() < 0.3) {
        dim.spawnParticle("minecraft:totem_particle", {
          x: loc.x + (Math.random() - 0.5) * 36,
          y: loc.y + 2 + Math.random() * 6,
          z: loc.z + (Math.random() - 0.5) * 36
        });
      }
    }
  },

  // --------------------------------------------------------------------------
  // 3. 趣味氣象 (Whimsical Weather Events)
  // --------------------------------------------------------------------------
  tnt_rain: {
    id: "tnt_rain",
    category: "fun",
    name: "💣 TNT 慶典雨 (TNT Celebration Rain)",
    icon: "textures/items/fireworks",
    desc: "高空落下裝飾性狂歡爆炸特效，繽紛璀璨，0方塊破壞，純安全狂歡！",
    onStart(dim) {},
    tick(dim, loc) {
      if (Math.random() < 0.5) {
        const boomX = loc.x + (Math.random() - 0.5) * 35;
        const boomZ = loc.z + (Math.random() - 0.5) * 35;
        const boomY = loc.y + 8 + Math.random() * 10;
        dim.spawnParticle("minecraft:huge_explosion_emitter", { x: boomX, y: boomY, z: boomZ });
        dim.spawnParticle("minecraft:basic_crit_particle", { x: boomX, y: boomY, z: boomZ });
        try {
          dim.playSound("random.explode", { x: boomX, y: boomY, z: boomZ }, { volume: 0.4, pitch: 1.6 });
        } catch (_) {}
      }
    }
  },
  slime_shower: {
    id: "slime_shower",
    category: "fun",
    name: "🟢 歡樂史萊姆雨 (Slime Shower)",
    icon: "textures/items/slimeball",
    desc: "翠綠史萊姆膠質天降，伴隨噗啾彈跳音效，趣味滿滿，絕不卡服破壞。",
    onStart(dim) {},
    tick(dim, loc) {
      for (let i = 0; i < 5; i++) {
        const sx = loc.x + (Math.random() - 0.5) * 38;
        const sz = loc.z + (Math.random() - 0.5) * 38;
        dim.spawnParticle("minecraft:slime_particle", { x: sx, y: loc.y + 1 + Math.random() * 8, z: sz });
      }
      if (Math.random() < 0.2) {
        try {
          dim.playSound("mob.slime.attack", loc, { volume: 0.6, pitch: 1.3 });
        } catch (_) {}
      }
    }
  },
  lightning_show: {
    id: "lightning_show",
    category: "fun",
    name: "⚡ 安全閃電秀 (Safe Lightning Show)",
    icon: "textures/items/nether_star",
    desc: "定時劈落震撼雷霆光柱，聲光效果拉滿，無火焰、無傷害、安全觀賞！",
    onStart(dim) {},
    tick(dim, loc) {
      if (Math.random() < 0.25) {
        const lx = loc.x + (Math.random() - 0.5) * 36;
        const lz = loc.z + (Math.random() - 0.5) * 36;
        for (let y = loc.y; y <= loc.y + 20; y += 2) {
          dim.spawnParticle("minecraft:electric_spark_particle", { x: lx, y, z: lz });
        }
        dim.spawnParticle("minecraft:totem_particle", { x: lx, y: loc.y + 1, z: lz });
        try {
          dim.playSound("ambient.weather.lightning.impact", { x: lx, y: loc.y, z: lz }, { volume: 0.8, pitch: 1.1 });
        } catch (_) {}
      }
    }
  },
  shooting_stars: {
    id: "shooting_stars",
    category: "fun",
    name: "⭐ 許願星星雨 (Stars Shower)",
    icon: "textures/items/gold_nugget",
    desc: "璀璨金黃星塵如初雪般曼妙飄灑，伴隨清脆空靈風鈴，浪漫夢幻。",
    onStart(dim) {},
    tick(dim, loc) {
      for (let i = 0; i < 5; i++) {
        dim.spawnParticle("minecraft:villager_happy", {
          x: loc.x + (Math.random() - 0.5) * 42,
          y: loc.y + 4 + Math.random() * 10,
          z: loc.z + (Math.random() - 0.5) * 42
        });
      }
      if (Math.random() < 0.12) {
        try {
          dim.playSound("chime.amethyst_block", loc, { volume: 0.7, pitch: 1.4 });
        } catch (_) {}
      }
    }
  },
  anti_gravity: {
    id: "anti_gravity",
    category: "fun",
    name: "🛸 反重力風暴 (Anti-Gravity Storm)",
    icon: "textures/items/feather",
    desc: "9區塊內引力驟減！身處其中的所有玩家獲得超輕盈跳躍與緩降漫步！",
    onStart(dim) {},
    tick(dim, loc, players) {
      for (let i = 0; i < 4; i++) {
        dim.spawnParticle("minecraft:totem_particle", {
          x: loc.x + (Math.random() - 0.5) * 40,
          y: loc.y + Math.random() * 6,
          z: loc.z + (Math.random() - 0.5) * 40
        });
      }
      if (players && players.length > 0) {
        for (const p of players) {
          try {
            p.addEffect("slow_falling", 60, { amplifier: 1, showParticles: false });
            p.addEffect("jump_boost", 60, { amplifier: 2, showParticles: false });
          } catch (_) {}
        }
      }
    }
  },
  rainbow_sky: {
    id: "rainbow_sky",
    category: "fun",
    name: "🌈 祥瑞彩虹天 (Prismatic Rainbow Sky)",
    icon: "textures/items/clock_item",
    desc: "晴空中高懸七彩虹霓，絢麗光譜微粒鋪滿天際，祥瑞滿盈。",
    onStart(dim) {
      applyWeather(dim, "clear");
    },
    tick(dim, loc) {
      const radius = 22;
      for (let angle = 0; angle <= Math.PI; angle += Math.PI / 8) {
        const rx = loc.x + Math.cos(angle) * radius;
        const ry = loc.y + 12 + Math.sin(angle) * 10;
        const rz = loc.z + (Math.sin(angle * 2) * 4);
        const pName = (angle < Math.PI / 3) ? "minecraft:redstone_ore_dust_particle" : ((angle < (Math.PI * 2 / 3)) ? "minecraft:villager_happy" : "minecraft:totem_particle");
        dim.spawnParticle(pName, { x: rx, y: ry, z: rz });
      }
    }
  }
};

// ============================================================================
// 🌍 氣象領域執行引擎 (Weather Zone Loop & Persistence)
// ============================================================================
let activeWeatherZones = [];

function loadWeatherZones() {
  try {
    const raw = world.getDynamicProperty("weather_zones_v1");
    if (raw && typeof raw === "string") {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        activeWeatherZones = arr.filter(z => z.endTime > Date.now());
      }
    }
  } catch (_) {
    activeWeatherZones = [];
  }
}

function saveWeatherZones() {
  try {
    const clean = activeWeatherZones.filter(z => z.endTime > Date.now());
    world.setDynamicProperty("weather_zones_v1", JSON.stringify(clean));
  } catch (_) {}
}

// Script API 2.x 開機早期不能讀 dynamic property，延後到第一個 tick 才讀，避免 reload 後領域遺失
let zonesLoaded = false;
system.run(() => {
  loadWeatherZones();
  zonesLoaded = true;
});

function zonePlayers(dim, zone) {
  let list = [];
  try { list = dim.getPlayers({ location: zone.center, maxDistance: 40 }); } catch (_) {}
  return list.filter(p => {
    try { return inBox(zone.box, p.location); } catch (_) { return false; }
  });
}

// ---------------------------------------------------------------------------
// ❄️ 積雪：只在領域內放雪片，記錄座標，結束時只移除自己放的雪
// ---------------------------------------------------------------------------
const SNOW_CAP = 1500;
const SNOW_PENDING_KEY = "wz_snow_pending_v1";
const NO_SNOW_ON = /slab|stairs|fence|wall|door|pane|chest|torch|carpet|rail|flower|sapling|button|pressure_plate|sign|bed|lantern|ladder|vine|grass|fern|bush|crop|wheat|carrot|potato|beetroot|sugar_cane|kelp|seagrass|water|lava|ice|snow|campfire|hopper|banner|head|skull|pot|candle|chain|bars|cobweb|portal|frame|lever|redstone|repeater|comparator|anvil|bell|cake|cactus|bamboo|dripleaf|azalea|mushroom|roots|amethyst|end_rod|scaffolding|leaves_bush/;
const snowCache = new Map();
const snowLastSave = new Map();

function snowKey(zone) { return "wz_snow_" + zone.id; }

function getSnowList(zone) {
  if (!snowCache.has(zone.id)) {
    let arr = [];
    try {
      const raw = world.getDynamicProperty(snowKey(zone));
      if (typeof raw === "string" && raw.length > 0) arr = raw.split(";");
    } catch (_) {}
    snowCache.set(zone.id, arr);
  }
  return snowCache.get(zone.id);
}

function saveSnowList(zone, force) {
  const now = Date.now();
  if (!force && now - (snowLastSave.get(zone.id) || 0) < 5000) return;
  snowLastSave.set(zone.id, now);
  try { world.setDynamicProperty(snowKey(zone), (snowCache.get(zone.id) || []).join(";")); } catch (_) {}
}

function snowCoverTick(dim, zone, n) {
  const list = getSnowList(zone);
  if (list.length >= SNOW_CAP) return;
  const b = zone.box;
  let added = false;
  for (let i = 0; i < n; i++) {
    const x = b.minX + Math.floor(Math.random() * (b.maxX - b.minX));
    const z = b.minZ + Math.floor(Math.random() * (b.maxZ - b.minZ));
    let top;
    try { top = dim.getTopmostBlock({ x, z }); } catch (_) { continue; }
    if (!top) continue;
    if (NO_SNOW_ON.test(top.typeId)) continue;
    try { if (top.isSolid === false) continue; } catch (_) {}
    let above;
    try { above = top.above(); } catch (_) { continue; }
    if (!above || !above.isAir) continue;
    try {
      above.setType("minecraft:snow_layer");
      list.push(x + "," + above.y + "," + z);
      added = true;
    } catch (_) {}
  }
  if (added) saveSnowList(zone, false);
}

function removeSnowAt(dim, list) {
  const left = [];
  for (const s of list) {
    const p = s.split(",").map(Number);
    if (p.length !== 3 || p.some(isNaN)) continue;
    let blk;
    try { blk = dim.getBlock({ x: p[0], y: p[1], z: p[2] }); } catch (_) { left.push(s); continue; }
    if (!blk) { left.push(s); continue; } // 區塊未載入，之後再清
    try { if (blk.typeId === "minecraft:snow_layer") blk.setType("minecraft:air"); } catch (_) {}
  }
  return left;
}

function loadSnowPending() {
  try {
    const raw = world.getDynamicProperty(SNOW_PENDING_KEY);
    if (typeof raw === "string" && raw) return JSON.parse(raw);
  } catch (_) {}
  return {};
}

function saveSnowPending(obj) {
  try {
    const keys = Object.keys(obj).filter(k => obj[k] && obj[k].length > 0);
    if (keys.length === 0) world.setDynamicProperty(SNOW_PENDING_KEY, undefined);
    else world.setDynamicProperty(SNOW_PENDING_KEY, JSON.stringify(obj));
  } catch (_) {}
}

function cleanupSnow(zone) {
  if (!zone) return;
  const list = getSnowList(zone);
  snowCache.delete(zone.id);
  snowLastSave.delete(zone.id);
  try { world.setDynamicProperty(snowKey(zone), undefined); } catch (_) {}
  if (list.length === 0) return;
  let dim;
  try { dim = world.getDimension(zone.dimId); } catch (_) { return; }
  const left = removeSnowAt(dim, list);
  if (left.length > 0) {
    const pend = loadSnowPending();
    pend[zone.dimId] = (pend[zone.dimId] || []).concat(left).slice(-3000);
    saveSnowPending(pend);
  }
}

// 每 5 秒重試清除當時未載入區塊的積雪
system.runInterval(() => {
  if (!zonesLoaded) return;
  const pend = loadSnowPending();
  const dims = Object.keys(pend);
  if (dims.length === 0) return;
  let changed = false;
  for (const d of dims) {
    try {
      const before = pend[d].length;
      pend[d] = removeSnowAt(world.getDimension(d), pend[d]);
      if (pend[d].length !== before) changed = true;
    } catch (_) {}
  }
  if (changed) saveSnowPending(pend);
}, 100);

function restoreDimWeather(dimId) {
  // 同維度還有其他領域時不要覆蓋
  if (activeWeatherZones.some(z => z.dimId === dimId)) return;
  try { applyWeather(world.getDimension(dimId), "clear"); } catch (_) {}
}

// 每 10 ticks (0.5 秒) 觸發一次天氣特效
system.runInterval(() => {
  try {
    if (!zonesLoaded) return;
    if (!activeWeatherZones || activeWeatherZones.length === 0) return;

    const now = Date.now();
    let changed = false;

    for (let i = activeWeatherZones.length - 1; i >= 0; i--) {
      const zone = activeWeatherZones[i];
      if (now >= zone.endTime) {
        try {
          const dim = world.getDimension(zone.dimId);
          if (dim) {
            const players = dim.getPlayers({ location: zone.center, maxDistance: 48 });
            for (const p of players) {
              p.sendMessage(`§e[氣象領域] 身邊 9 區塊的【§d${zone.name}§e】持續時間已滿 20 分鐘，天象已復原歸於平靜。`);
            }
          }
        } catch (_) {}
        activeWeatherZones.splice(i, 1);
        cleanupSnow(zone);
        restoreDimWeather(zone.dimId);
        changed = true;
        continue;
      }

      const def = WEATHER_TYPES[zone.type];
      if (!def) continue;

      try {
        const dim = world.getDimension(zone.dimId);
        if (!dim) continue;
        if (!zone.box) {
          const cx = Math.floor(zone.center.x / 16);
          const cz = Math.floor(zone.center.z / 16);
          zone.box = { minX: (cx - 1) * 16, maxX: (cx + 2) * 16, minZ: (cz - 1) * 16, maxZ: (cz + 2) * 16 };
        }

        const inside = zonePlayers(dim, zone);
        if (inside.length === 0) continue; // 沒人在領域內：不消耗效能、不干擾別處天氣

        // 原版天氣是整個維度共用，所以只要有人在領域內就持續重新套用，維持 20 分鐘
        if (!zone.lastApply || now - zone.lastApply >= WEATHER_MAINTAIN_MS) {
          zone.lastApply = now;
          try { def.onStart(dim); } catch (_) {}
        }

        const sd = safeDim(dim);
        // 特效在領域中心與領域內玩家身邊各生成一次，玩家才看得到
        try { def.tick(sd, zone.center, inside); } catch (_) {}
        if (typeof def.groundTick === "function") {
          try { def.groundTick(dim, zone); } catch (_) {}
        }
        for (const p of inside.slice(0, 4)) {
          try { def.tick(sd, p.location, []); } catch (_) {}
        }
      } catch (_) {}
    }

    if (changed) saveWeatherZones();
  } catch (err) {
    console.warn("[WeatherEngine] loop error: " + err);
  }
}, 10);

// ============================================================================
// 🎭 付費娛樂主選單
// ============================================================================
export function openEntertainmentShopMenu(player, eco) {
  if (!player || !player.isValid) return;
  if (!eco || typeof eco.getCoins !== "function") return;

  const coins = eco.getCoins(player);

  const form = new ActionFormData();
  form.title("§c§l付費娛樂特許專欄§r");

  let body = "§f【冒險者】§e" + player.name + "§r ｜ 錢包：§6" + fmt(coins) + " 金幣§r\n";
  body += "§7──────────────────────────\n";
  body += "§6【 🌦️ 氣象掌控之術 】\n";
  body += "§7• 可於當前維度改變身邊 §e9 個區塊 (3x3領域)§7 的天氣與特殊天候！\n";
  body += "§7• 效果持續時間：§a20 分鐘§7 ｜ 單次施展：§650,000 金幣§7\n";
  body += "§7• 支援常規氣象、極光、血月、流星雨、沙塵暴、魔法風暴與歡樂氣象！\n";
  body += "§7• 費用 §a100% 全額回流國庫儲備§7，維持經濟閉環。\n";
  body += "§7──────────────────────────\n";
  body += "§d【 📖 附身之書專賣 】\n";
  body += "§7• 取得生物控制權：10 分鐘 (5萬幣) ｜ 20 分鐘 (10萬幣)\n";
  body += "§7──────────────────────────";
  form.body(body);

  form.button("§6【 🌦️ 氣象掌控之術 (9區塊自訂天氣) 】\n§7售價 §650,000 金幣§7 ｜ 改變身邊 9 區塊天氣 20 分鐘", "textures/items/clock_item");
  form.button("§d【 📖 購買附身之書 ｜ 10 分鐘 】\n§7售價 §650,000 金幣§7 ｜ 附身操控生物", "textures/items/book_normal");
  form.button("§5【 📖 購買附身之書 ｜ 20 分鐘 】\n§7售價 §6100,000 金幣§7 ｜ 附身操控生物", "textures/items/book_normal");
  form.button("§8⬅ 返回交易所主選單", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled) return;
    const sel = res.selection;
    if (sel === 0) {
      system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
      return;
    }
    if (sel === 1) {
      system.runTimeout(() => openConfirm(player, eco, 10), 2);
      return;
    }
    if (sel === 2) {
      system.runTimeout(() => openConfirm(player, eco, 20), 2);
      return;
    }
    if (sel === 3) {
      system.runTimeout(() => { if (typeof eco.back === "function") eco.back(player); }, 2);
      return;
    }
  }).catch((err) => {
    console.warn("[EntShop] openEntertainmentShopMenu error: " + err);
  });
}

// ============================================================================
// 🌦️ 氣象掌控之術分類導覽
// ============================================================================
function openWeatherControlMainMenu(player, eco) {
  if (!player || !player.isValid) return;
  const coins = eco.getCoins(player);

  // 檢查玩家當前是否已有施展中的氣象領域
  const myActive = activeWeatherZones.find(z => z.creatorId === player.id && z.endTime > Date.now());

  const form = new ActionFormData();
  form.title("§6§l🌦️ 氣象掌控之術 (9區塊自訂天氣)§r");

  let body = "§f【冒險者】§e" + player.name + "§r ｜ 錢包餘額：§6" + fmt(coins) + " 金幣§r\n";
  body += "§7──────────────────────────\n";
  body += "§e【 氣象掌控規範 】\n";
  body += "§f• 施法維度：§a" + getDimensionName(player.dimension.id) + "§r\n";
  body += "§f• 影響範圍：§b身邊 3x3 區塊領域 (約 48x48 格)§r\n";
  body += "§f• 持續時間：§e20 分鐘 (1,200 秒)§r\n";
  body += "§f• 施展費用：§6" + fmt(WEATHER_PRICE) + " 金幣§7 (100% 全額回流國庫儲備)\n";
  body += "§7──────────────────────────\n";

  if (myActive) {
    const remainMin = Math.ceil((myActive.endTime - Date.now()) / 60000);
    body += "§a【 目前進行中 】：§d" + myActive.name + "§a (剩餘約 §e" + remainMin + " 分鐘§a)\n";
    body += "§7──────────────────────────\n";
  }

  body += "§7請選擇您欲召喚降臨的氣象類別：";
  form.body(body);

  form.button("§e【 🌤️ 常規自然氣象 (4 種) 】\n§7晴空萬里 · 綿綿細雨 · 狂暴雷雨 · 嚴冬暴風雪", "textures/items/clock_item");
  form.button("§d【 🌌 特殊天氣事件 (7 種) 】\n§7極光仙境 · 猩紅血月 · 璀璨流星雨 · 迷霧幽谷 · 荒漠沙塵暴 · 奧術魔法風暴 · 永恆黃昏", "textures/items/amethyst_shard");
  form.button("§a【 🎭 趣味歡樂氣象 (6 種) 】\n§7TNT慶典雨 · 歡樂史萊姆雨 · 安全閃電秀 · 許願星星雨 · 反重力風暴 · 祥瑞彩虹天", "textures/items/fireworks");
  if (myActive) {
    form.button("§c【 🛑 提前驅散／解除當前氣象領域 】\n§7手動復原天象並平息領域", "textures/ui/cancel");
  }
  form.button("§8⬅ 返回娛樂特許專欄", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled) return;
    const sel = res.selection;
    if (sel === 0) {
      system.runTimeout(() => openWeatherCategoryList(player, eco, "nature"), 2);
      return;
    }
    if (sel === 1) {
      system.runTimeout(() => openWeatherCategoryList(player, eco, "special"), 2);
      return;
    }
    if (sel === 2) {
      system.runTimeout(() => openWeatherCategoryList(player, eco, "fun"), 2);
      return;
    }
    if (myActive && sel === 3) {
      system.runTimeout(() => dispelMyWeather(player, eco), 2);
      return;
    }
    // 返回
    system.runTimeout(() => openEntertainmentShopMenu(player, eco), 2);
  }).catch((err) => {
    console.warn("[Weather] openWeatherControlMainMenu error: " + err);
  });
}

// ============================================================================
// 📋 氣象清單子選單
// ============================================================================
function openWeatherCategoryList(player, eco, catKey) {
  if (!player || !player.isValid) return;

  const list = Object.values(WEATHER_TYPES).filter(w => w.category === catKey);

  const form = new ActionFormData();
  let catTitle = "氣象清單";
  if (catKey === "nature") catTitle = "🌤️ 常規自然氣象";
  else if (catKey === "special") catTitle = "🌌 特殊天氣事件";
  else if (catKey === "fun") catTitle = "🎭 趣味歡樂氣象";

  form.title(`§6§l${catTitle}§r`);
  form.body(`§7選擇想要施展的氣象（消耗 §6${fmt(WEATHER_PRICE)} 金幣§7，持續 20 分鐘，回流國庫）：`);

  for (const w of list) {
    form.button(`${w.name}
§7${w.desc}`, w.icon);
  }
  form.button("§8⬅ 返回氣象類別", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled) return;
    const sel = res.selection;
    if (sel === list.length) {
      system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
      return;
    }
    const chosen = list[sel];
    if (!chosen) return;
    system.runTimeout(() => openWeatherConfirm(player, eco, chosen.id), 2);
  }).catch((err) => {
    console.warn("[Weather] openWeatherCategoryList error: " + err);
  });
}

// ============================================================================
// ⚠️ 氣象施展確認對話框
// ============================================================================
function openWeatherConfirm(player, eco, weatherId) {
  if (!player || !player.isValid) return;
  const def = WEATHER_TYPES[weatherId];
  if (!def) return;

  const coins = eco.getCoins(player);
  const enough = coins >= WEATHER_PRICE;

  const form = new ActionFormData();
  form.title("§6§l確認施展氣象掌控之術§r");

  let body = "§f您即將施展：§e§l" + def.name + "§r\n\n";
  body += "§7• 氣象效果：§f" + def.desc + "\n";
  body += "§7• 施展維度：§a" + getDimensionName(player.dimension.id) + "\n";
  body += "§7• 影響範圍：§b身邊 3x3 區塊領域 (48x48 格)§r\n";
  body += "§7• 持續時間：§e20 分鐘§7 (全自動運行)\n";
  body += "§7• 施法費用：§6" + fmt(WEATHER_PRICE) + " 金幣§7 (100% 全額回流國庫儲備)\n\n";
  body += "§7您的個人錢包餘額：§6" + fmt(coins) + " 金幣§r\n";

  if (enough) {
    body += "§a✔ 餘額充足，確認後將立即扣款並降臨天象！";
  } else {
    body += "§c❌ 餘額不足！還差 §6" + fmt(WEATHER_PRICE - coins) + " 金幣§c。";
  }
  form.body(body);

  if (enough) {
    form.button("§a【 確認施展並扣款 50,000 金幣 】", "textures/ui/confirm");
  } else {
    form.button("§c【 金幣不足無法施展 】", "textures/ui/cancel");
  }
  form.button("§8⬅ 取消返回", "textures/ui/arrow_left");

  form.show(player).then((res) => {
    if (res.canceled || res.selection !== 0 || !enough) {
      system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
      return;
    }
    system.runTimeout(() => executeWeatherChange(player, eco, weatherId), 2);
  }).catch((err) => {
    console.warn("[Weather] openWeatherConfirm error: " + err);
  });
}

// ============================================================================
// 🚀 執行氣象改變核心
// ============================================================================
function executeWeatherChange(player, eco, weatherId) {
  if (!player || !player.isValid) return;
  const def = WEATHER_TYPES[weatherId];
  if (!def) return;

  const coins = eco.getCoins(player);
  if (coins < WEATHER_PRICE) {
    player.sendMessage(`§c[氣象掌控] 金幣不足！需要 §6${fmt(WEATHER_PRICE)} 金幣§c，目前僅有 §6${fmt(coins)} 金幣§c。`);
    system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
    return;
  }

  // 扣款
  if (!eco.removeCoins(player, WEATHER_PRICE)) {
    player.sendMessage("§c[氣象掌控] 扣款失敗，請確認餘額後重試。");
    return;
  }

  // 100% 回流國庫
  const newTreasury = eco.addTreasury(WEATHER_PRICE, "entertainment_weather_control");

  // 計算 9 區塊範圍
  const pLoc = player.location;
  const cx = Math.floor(pLoc.x / 16);
  const cz = Math.floor(pLoc.z / 16);
  const box = {
    minX: (cx - 1) * 16,
    maxX: (cx + 2) * 16,
    minZ: (cz - 1) * 16,
    maxZ: (cz + 2) * 16
  };

  // 移除該玩家舊有在此維度的領域
  activeWeatherZones = activeWeatherZones.filter(z => {
    const replaced = z.creatorId === player.id && z.dimId === player.dimension.id;
    if (replaced) cleanupSnow(z);
    return !replaced;
  });

  const zone = {
    id: `wz_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type: weatherId,
    name: def.name,
    creatorName: player.name,
    creatorId: player.id,
    dimId: player.dimension.id,
    center: { x: pLoc.x, y: pLoc.y, z: pLoc.z },
    box,
    startTime: Date.now(),
    endTime: Date.now() + WEATHER_DURATION_MS
  };

  activeWeatherZones.push(zone);
  saveWeatherZones();

  // 觸發初始啟動動作 (如指令)
  def.onStart(player.dimension);

  // 播放成功特效與音效
  try {
    player.playSound("beacon.activate", { volume: 1.0, pitch: 1.0 });
    player.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.2 });
  } catch (_) {}

  // 全服發送榮耀天象公告
  const dimName = getDimensionName(player.dimension.id);
  const posStr = `[${Math.round(pLoc.x)}, ${Math.round(pLoc.y)}, ${Math.round(pLoc.z)}]`;

  world.sendMessage(
    `§6§l╔════════════════════════════════════════════════╗\n` +
    `§e  🌦️  §a§l【氣象掌控之術 · 天象異變】§e  🌦️\n` +
    `§f  施法勇者：§b§l${player.name}\n` +
    `§f  降臨氣象：§d§l${def.name}\n` +
    `§f  施法維度：§e${dimName} §7(中心座標: ${posStr})\n` +
    `§f  影響範圍：§a身邊 3x3 (9個) 區塊領域\n` +
    `§f  持續時間：§620 分鐘\n` +
    `§f  國庫回流：§a+50,000 金幣已入庫 (當前國庫: ${fmt(newTreasury)} 幣)\n` +
    `§6§l╚════════════════════════════════════════════════╝§r`
  );

  player.sendMessage(
    `§a[氣象掌控] 施法成功！【${def.name}】已成功降臨於身邊 9 個區塊！\n` +
    `§7• 效果將持續 §e20 分鐘§7，期間離開領域或重登皆不受影響。\n` +
    `§7• 若欲提前結束，可隨時至娛樂專欄選擇「提前驅散」。`
  );

  system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
}

// ============================================================================
// 🛑 提前驅散／解除當前氣象
// ============================================================================
function dispelMyWeather(player, eco) {
  if (!player || !player.isValid) return;

  const idx = activeWeatherZones.findIndex(z => z.creatorId === player.id);
  if (idx === -1) {
    player.sendMessage("§c[氣象掌控] 您目前沒有任何正在施展中的氣象領域。");
    system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
    return;
  }

  const removed = activeWeatherZones.splice(idx, 1)[0];
  cleanupSnow(removed);
  saveWeatherZones();

  // 若為主世界常規天氣，重設回晴天
  restoreDimWeather(removed.dimId);

  try {
    player.playSound("random.fizz", { volume: 0.8, pitch: 1.0 });
  } catch (_) {}

  player.sendMessage(`§a[氣象掌控] 已成功平息並提前驅散【${removed.name}】氣象領域，周圍天象已恢復平靜。`);
  system.runTimeout(() => openWeatherControlMainMenu(player, eco), 2);
}

// ============================================================================
// 📖 附身之書舊有邏輯（100% 完整保留）
// ============================================================================
function rulesText() {
  let t = "";
  t += "§7• 手持附身之書，點擊（攻擊／互動）目標生物即可附身。\n";
  t += "§7• 附身期間：靈魂進入生物體內，像平常一樣走路、跳躍、攻擊（攻擊力依生物種類）\n";
  t += "§7• 飛行生物按住跳躍上升；受到的傷害由生物承受，生物死亡即解除\n";
  t += "§b• 技能：右鍵點方塊／連按兩下跳躍（依生物種類）\n";
  t += "§a• 結束後靈魂返回原本身體所在的位置\n";
  t += "§7• 解除：潛行＋跳躍按住 1 秒\n";
  t += "§c• 無法附身玩家與 Boss（終界龍／凋靈／監守者／遠古守衛者）\n";
  t += "§7• 成功附身時消耗一本書，時間到自動解除\n";
  t += "§7• 購買金額 §a100% 回流國庫§7，維持經濟閉環\n";
  return t;
}

function openConfirm(player, eco, minutes) {
  if (!player || !player.isValid) return;
  const def = POSSESSION_BOOKS[minutes];
  const coins = eco.getCoins(player);
  const enough = coins >= def.price;

  const form = new ActionFormData();
  form.title("§c§l付費娛樂付費功能§r");
  let body = "§f商品：§e" + def.name + "\n\n";
  body += "§7售價：§6" + fmt(def.price) + " 金幣§r\n";
  body += "§7錢包：§6" + fmt(coins) + " 金幣§r\n\n";
  body += enough
    ? "§a確認後將立即扣款，並發放 1 本附身之書。"
    : "§c金幣不足，還差 §6" + fmt(def.price - coins) + " 金幣§c。";
  body += "\n§7購買金額將 100% 回流國庫。";
  form.body(body);
  form.button("§a確認購買");
  form.button("§c取消");

  form.show(player).then((res) => {
    if (res.canceled || res.selection !== 0) {
      system.runTimeout(() => openEntertainmentShopMenu(player, eco), 2);
      return;
    }
    system.runTimeout(() => purchasePossession(player, eco, minutes), 2);
  }).catch((err) => {
    console.warn("[EntShop] openConfirm error: " + err);
  });
}

function purchasePossession(player, eco, minutes) {
  if (!player || !player.isValid) return;
  const def = POSSESSION_BOOKS[minutes];
  if (!def) return;

  const coins = eco.getCoins(player);
  if (coins < def.price) {
    player.sendMessage("§c[付費娛樂] 金幣不足！需要 §6" + fmt(def.price) + " 金幣§c，目前僅有 §6" + fmt(coins) + " 金幣§c。");
    system.runTimeout(() => openEntertainmentShopMenu(player, eco), 2);
    return;
  }

  const item = createPossessionBook(minutes);
  if (!item) {
    player.sendMessage("§c[付費娛樂] 物品生成失敗，未扣款，請聯繫管理員。");
    return;
  }
  if (!eco.removeCoins(player, def.price)) {
    player.sendMessage("§c[付費娛樂] 扣款失敗（餘額不足），請重試。");
    return;
  }
  const treasury = eco.addTreasury(def.price, "entertainment_possession");
  eco.giveItem(player, item);

  try { player.playSound("random.orb", { pitch: 1.2, volume: 1.0 }); } catch (err) {}
  player.sendMessage("§a[付費娛樂] 購買成功！花費 §6" + fmt(def.price) + " 金幣§a（已回流國庫，當前國庫：§6" + fmt(treasury) + " 幣§a）。");
  player.sendMessage("§e[附身之書] 手持書本，點擊（攻擊／互動）生物即可附身。");
  system.runTimeout(() => openEntertainmentShopMenu(player, eco), 2);
}
