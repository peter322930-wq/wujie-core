import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system, GameMode, WeatherType, CommandPermissionLevel, CustomCommandStatus, EquipmentSlot } = mc;
const { ActionFormData, ModalFormData } = mui;
import { handleSortCommand, openSortingMenu } from "./inventory_sorter.js";
import { openBackpackWikiMenu } from "./item_encyclopedia.js";
import { startBoundaryPreview } from "./mushroom_ward.js";
import { openMarketMainMenu } from "./economy_market.js";
import { openAiBotControlMenu, isAuthorizedAiOwner } from "./ai_companion_bot.js";
import { openAiPlayerMenu, startAiPlayerWoodcutting, stopAiPlayerWoodcutting, openAutoTunnelMenu } from "./server_features.js";
import { openPlayerAnalyticsMenu, generateHourlyReport } from "./player_analytics.js";

// ============================================================================
// Minecraft Bedrock - 終極無損成就管理系統
// 特色：
// 1. cheatsRequired: false -> 徹底解除「在此世界上作弊無法啟用」限制！
// 2. 支援 /a:c, /a:s, /a:menu, /admin:menu, /admin:c 等官方 Slash 指令
// 3. 實體工具捷徑：手持「木棒 (Stick)」或「指南針」潛行揮動/右鍵點地即開控制台
// 4. 世界純淨 survival，allow-cheats=false，全服 100% 正常結算 Xbox Live 成就
// ============================================================================

const SUPER_ADMINS = [
  globalThis.__WJ.owner,
  globalThis.__WJ.owner,
  globalThis.__WJ.owner,
  globalThis.__WJ.owner
];

function isOwnerAccount(player) {
  if (!player || !player.isValid) return false;
  const name = String(player.name || "").toLowerCase().replace(/\s+/g, "");
  return name === globalThis.__WJ.owner || SUPER_ADMINS.some(admin => admin.toLowerCase().replace(/\s+/g, "") === name);
}

function isPlayerAdmin(player) {
  if (!player || !player.isValid) return false;
  // 精確比對白名單（忽略空格與大小寫）：不可再用 includes("主人")，
  // 否則任何暱稱含 主人 的帳號都能直接取得管理員權限（創造/給予/傳送）。
  const name = player.name ? player.name.toLowerCase().replace(/\s+/g, "") : "";
  if (!name) return false;
  if (SUPER_ADMINS.some(admin => admin.toLowerCase().replace(/\s+/g, "") === name)) return true;
  try {
    if (player.hasTag("admin") || player.hasTag("op")) return true;
  } catch (_) {}
  return false;
}

function resolveGameMode(type) {
  const t = String(type).toLowerCase();
  if (t === "c" || t === "creative" || t === "1") {
    return GameMode?.creative ?? GameMode?.Creative ?? "creative";
  }
  if (t === "s" || t === "survival" || t === "0") {
    return GameMode?.survival ?? GameMode?.Survival ?? "survival";
  }
  if (t === "a" || t === "adventure" || t === "2") {
    return GameMode?.adventure ?? GameMode?.Adventure ?? "adventure";
  }
  if (t === "sp" || t === "spectator" || t === "3") {
    return GameMode?.spectator ?? GameMode?.Spectator ?? "spectator";
  }
  return null;
}

function setPlayerGameMode(player, modeKey) {
  try {
    const targetMode = resolveGameMode(modeKey);
    player.setGameMode(targetMode);
    const modeNames = { c: "創造模式", s: "生存模式", sp: "旁觀模式 (穿牆)", a: "冒險模式" };
    player.sendMessage(`§a[管理員] 已切換為 §e${modeNames[modeKey] || modeKey}§a (成就維持 100% 正常結算)`);
  } catch (err) {
    player.sendMessage(`§c模式切換失敗: ${err}`);
  }
}

function setWorldTime(timeTicks) {
  try {
    if (typeof world.setTimeOfDay === "function") {
      world.setTimeOfDay(timeTicks);
      return true;
    }
  } catch (_) {}
  try {
    const dim = world.getDimension("overworld");
    dim.runCommand(`time set ${timeTicks}`);
    return true;
  } catch (_) {}
  return false;
}

function setDimensionWeather(dimension, weatherName) {
  const wn = weatherName.toLowerCase();
  let targetType = WeatherType?.Clear ?? "Clear";
  let cmdName = "clear";
  if (wn === "rain") {
    targetType = WeatherType?.Rain ?? "Rain";
    cmdName = "rain";
  } else if (wn === "thunder") {
    targetType = WeatherType?.Thunder ?? "Thunder";
    cmdName = "thunder";
  }

  try {
    if (typeof dimension.setWeather === "function") {
      dimension.setWeather(targetType, 6000);
      return true;
    }
  } catch (_) {}
  try {
    dimension.runCommand(`weather ${cmdName} 6000`);
    return true;
  } catch (_) {}
  return false;
}

function healPlayer(player) {
  try {
    player.addEffect("instant_health", 20, { amplifier: 255, showParticles: false });
    player.addEffect("saturation", 20, { amplifier: 255, showParticles: false });
    const neg = ["poison", "wither", "slowness", "weakness", "mining_fatigue", "blindness", "hunger"];
    for (const eff of neg) {
      try { player.removeEffect(eff); } catch (_) {}
    }
    player.sendMessage("§a[管理員] 生命值與飽食度已補滿，負面效果已清除！");
  } catch (err) {
    player.sendMessage(`§c治療失敗: ${err}`);
  }
}

function toggleGodMode(player) {
  // 2026-11-16 主人：以前只是抗性 255＋抗火，模組 Boss 直接扣血、虛空、/kill 還是會死 → 改成真正無敵：
  //   1) 引擎層：shrink_bread_bp 的 player.json 有 damage_sensor，帶 ia_god 標籤 → 所有傷害都不算（要重開伺服器才生效）
  //   2) Boss 用程式扣最大血量 % 的招式：ia_god 跟測試免死一樣跳過（economy_market.js）
  //   3) 安全網（下面的 GOD_NET）：每 0.5 秒補滿血、滅火、清負面效果、掉出世界拉回來；萬一被打到也立刻補滿
  try {
    if (player.hasTag("ia_god")) {
      player.removeTag("ia_god");
      for (const e of ["resistance", "saturation", "fire_resistance", "water_breathing"]) { try { player.removeEffect(e); } catch (_) {} }
      player.sendMessage("§e[管理員] 無敵模式已關閉！");
    } else {
      player.addTag("ia_god");
      player.addEffect("resistance", 20000000, { amplifier: 255, showParticles: false });
      player.addEffect("saturation", 20000000, { amplifier: 255, showParticles: false });
      player.addEffect("fire_resistance", 20000000, { amplifier: 0, showParticles: false });
      player.addEffect("water_breathing", 20000000, { amplifier: 0, showParticles: false });
      player.sendMessage("§a[管理員] 真・無敵模式已開啟！§7(所有傷害無效、不會餓、不怕火和水、負面效果自動清除、掉出世界自動拉回)");
    }
  } catch (err) {
    player.sendMessage(`§c無敵模式設定失敗: ${err}`);
  }
}

// 真・無敵的安全網（2026-11-16）
const GOD_BAD = ["poison", "wither", "slowness", "weakness", "mining_fatigue", "blindness", "hunger", "nausea", "darkness", "levitation", "fatal_poison", "bad_omen", "infested", "oozing", "weaving", "wind_charged"];
function godRefill(p) {
  try { const h = p.getComponent("minecraft:health"); if (h && h.currentValue < h.effectiveMax) h.resetToMaxValue(); } catch (_) {}
  try { p.extinguishFire(); } catch (_) {}
}
try {
  world.afterEvents.entityHurt.subscribe((ev) => {
    const p = ev.hurtEntity;
    if (p && p.typeId === "minecraft:player" && p.hasTag("ia_god")) godRefill(p);
  });
} catch (_) {}
let godTick = 0;
system.runInterval(() => {
  godTick++;
  for (const p of world.getAllPlayers()) {
    if (!p.hasTag("ia_god")) continue;
    godRefill(p);
    if (godTick % 4 === 0) for (const e of GOD_BAD) { try { if (p.getEffect(e)) p.removeEffect(e); } catch (_) {} }
    try {
      const minY = p.dimension.id === "minecraft:overworld" ? -70 : -5;
      if (p.location.y < minY) { p.teleport({ x: p.location.x, y: p.dimension.id === "minecraft:the_end" ? 70 : 100, z: p.location.z }); p.sendMessage("§a[無敵] 掉出世界了，已經把你拉回來"); }
    } catch (_) {}
  }
}, 10);

function toggleNightVision(player) {
  try {
    const nv = player.getEffect("night_vision");
    if (nv) {
      player.removeEffect("night_vision");
      player.sendMessage("§e[管理員] 夜視效果已關閉！");
    } else {
      player.addEffect("night_vision", 200000, { amplifier: 0, showParticles: false });
      player.sendMessage("§a[管理員] 永久夜視已開啟！");
    }
  } catch (err) {
    player.sendMessage(`§c夜視設定失敗: ${err}`);
  }
}

function teleportSpawn(player) {
  try {
    const spawnLoc = world.getDefaultSpawnLocation ? world.getDefaultSpawnLocation() : { x: 0, y: 70, z: 0 };
    const overworld = world.getDimension("overworld");
    player.teleport(spawnLoc, { dimension: overworld });
    player.sendMessage("§a[管理員] 已傳送至世界出生點");
  } catch (err) {
    player.sendMessage(`§c傳送至出生點失敗: ${err}`);
  }
}

function executeServerLagCleanup(player) {
  let clearedXp = 0;
  const dims = ["overworld", "nether", "the_end"];

  for (const dName of dims) {
    try {
      const dim = world.getDimension(dName);
      if (!dim) continue;

      // 清除滯留未拾取的經驗球 (最常見的嚴重卡頓源，絕不動任何玩家掉落物)
      const xps = dim.getEntities({ type: "minecraft:xp_orb" });
      for (const orb of xps) {
        if (orb.isValid) {
          orb.remove();
          clearedXp++;
        }
      }
    } catch (_) {}
  }

  // 執行指令級清理確認 (確保非腳本實體也同步釋放未拾取經驗球)
  try {
    const overworld = world.getDimension("overworld");
    if (overworld) overworld.runCommand("kill @e[type=xp_orb]");
  } catch (_) {}

  const msg = `§a[伺服器優化] 經驗球清理完成！\n§7• 已清除滯留經驗球：§e${clearedXp}§7 顆\n§a✔ 伺服器實體負載已成功降載，所有玩家掉落物完整保留！`;
  if (player && player.isValid) {
    player.sendMessage(msg);
    try { player.playSound("random.orb", { volume: 1.0, pitch: 1.2 }); } catch (_) {}
  } else {
    console.warn("[ServerCleanup] " + msg);
  }
}

// 每 10 分鐘自動執行一次微型無感卡頓回收 (清除無人拾取的積存經驗球)
system.runInterval(() => {
  executeServerLagCleanup(null);
}, 20 * 60 * 10);

// -------------------------------------------------------------
// 圖形化管理選單 (UI)
// -------------------------------------------------------------
function openAdminMenu(player) {
  if (!player || !player.isValid) return;
  if (!isOwnerAccount(player)) {
    player.sendMessage("§c此選單指令僅限 主人 帳號專用。如需開啟全球交易所請輸入 /ah。");
    return;
  }
  const form = new ActionFormData()
    .title("§6§l★ 管理員控制台 (成就無損) ★")
    .body("§7所有管理功能皆繞過官方作弊限制，全服成就 100% 正常解鎖！§r\n請點選您要執行的功能：")
    .button("§e🛠️ 切換為 創造模式\n§8自由拿物資、飛行", "textures/items/diamond_pickaxe")
    .button("§a⚔️ 切換為 生存模式\n§8恢復正常冒險", "textures/items/iron_sword")
    .button("§b👁️ 切換為 旁觀模式\n§8穿牆勘查地底與礦脈", "textures/items/ender_eye")
    .button("§6☀️ 設為 白天", "textures/items/clock_item")
    .button("§1🌙 設為 夜晚", "textures/items/coal")
    .button("§f⛅ 設為 晴天", "textures/ui/World")
    .button("§c💖 瞬間補滿血食 & 清負面", "textures/items/apple_golden")
    .button("§d🛡️ 開關 真・無敵模式\n§8所有傷害無效/不餓/防火/不溺水", "textures/items/totem")
    .button("§9💡 開關 永久夜視\n§8黑夜地底全視野清晰", "textures/items/potion_bottle_drinkable")
    .button("§2🚀 傳送到其他玩家...", "textures/items/compass_item")
    .button("§5🧲 抓取玩家傳送過來...", "textures/items/lead")
    .button("§a📍 傳送至特定座標 (X, Y, Z)...", "textures/ui/World")
    .button("§3🌍 傳送至世界出生點", "textures/ui/World")
    .button("§e📦 一鍵背包與儲存整理\n§8堆疊並排、同類入庫、箱子整理", "textures/ui/inventory_icon")
    .button("§a📖 物品百科全書 (背包圖鑑)\n§8即時查閱各類物品特性與合成配方", "textures/ui/magnifyingGlass")
    .button("§d🍄 蘑菇守護結界管理\n§8查看全服 100×100 結界清單、傳送與預覽", "textures/blocks/mushroom_red")
    .button("§6💰 全球交易所 (拍賣/每日任務/限購店)\n§8自由上架、買賣物品、繳交任務賺金幣", "textures/ui/trade_icon")
    .button("§c🧹 一鍵伺服器防卡優化\n§8清除浮空經驗球、廢棄掉落物、回收實體算力", "textures/ui/refresh")
    .button("§b📊 玩家行為分析與 Telegram 推播\n§8即時監控、每小時報表、反作弊統計", "textures/ui/book_metatags_default");

  const isAiOwner = isAuthorizedAiOwner(player);
  if (isAiOwner) {
    form.button("§d🤖 專屬戰神 AI 夥伴控制台 (主人 專屬)\n§8秒怪護衛 / 自動砍樹挖礦 / 終界屠龍 / 藍圖蓋房", "textures/items/ender_eye");
    form.button("§6🪓 AI 玩家代理 · 自動伐木（用你自己的角色）\n§8真的走過去、轉向、挖樹、檢查背包 · 快捷選單", "textures/items/iron_axe");
    form.button("§6⛏️ 自動前進挖礦（隧道模式）\n§8一格一格往前走，遇牆自動揮鎬 · 連續小步/碎屑/掉落入包", "textures/items/diamond_pickaxe");
  }
  // 2026-11-25 太空維度快速傳送（space_bp 處理 space:go；沒裝 space_bp 時按了沒反應）
  const spaceIdx = isAiOwner ? 22 : 19;
  form.button("§b🌌 太空傳送（月球／火星／福爾圖娜／小行星帶）\n§8各星球、地城入口、龍族母艦、座標傳送", "textures/items/ender_pearl");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === spaceIdx) { try { player.runCommand("scriptevent space:go"); } catch (e) { player.sendMessage("§c太空維度還沒安裝在這台伺服器。"); } return; }
    switch (res.selection) {
      case 0: setPlayerGameMode(player, "c"); break;
      case 1: setPlayerGameMode(player, "s"); break;
      case 2: setPlayerGameMode(player, "sp"); break;
      case 3:
        setWorldTime(1000);
        player.sendMessage("§a[管理員] 時間已設定為 白天 (1000)");
        break;
      case 4:
        setWorldTime(13000);
        player.sendMessage("§a[管理員] 時間已設定為 夜晚 (13000)");
        break;
      case 5:
        setDimensionWeather(player.dimension, "clear");
        player.sendMessage("§a[管理員] 天氣已切換為 晴天");
        break;
      case 6: healPlayer(player); break;
      case 7: toggleGodMode(player); break;
      case 8: toggleNightVision(player); break;
      case 9: system.runTimeout(() => openTeleportToPlayerMenu(player), 2); break;
      case 10: system.runTimeout(() => openTeleportPlayerHereMenu(player), 2); break;
      case 11: system.runTimeout(() => openTeleportCoordinatesMenu(player), 2); break;
      case 12: teleportSpawn(player); break;
      case 13: system.runTimeout(() => openSortingMenu(player), 2); break;
      case 14: system.runTimeout(() => openBackpackWikiMenu(player), 2); break;
      case 15: system.runTimeout(() => openMushroomWardMenu(player), 2); break;
      case 16: system.runTimeout(() => openMarketMainMenu(player), 2); break;
      case 17: executeServerLagCleanup(player); break;
      case 18: system.runTimeout(() => openPlayerAnalyticsMenu(player), 2); break;
      case 19:
        if (isAiOwner) {
          system.runTimeout(() => openAiBotControlMenu(player), 2);
        }
        break;
      case 20:
        if (isAiOwner) {
          system.runTimeout(() => openAiPlayerMenu(player, openAdminMenu), 2);
        }
        break;
      case 21:
        if (isAiOwner) {
          system.runTimeout(() => openAutoTunnelMenu(player, openAdminMenu), 2);
        }
        break;
    }
  }).catch((err) => {
    console.warn("[AdminMenu Error] " + err);
  });
}

function openMushroomWardMenu(player) {
  if (!player || !player.isValid) return;
  let wards = [];
  try {
    const raw = world.getDynamicProperty("ia:mushroom_wards");
    if (raw) wards = JSON.parse(raw);
  } catch (_) {}

  const form = new ActionFormData()
    .title("§6§l🍄 守護結界管理清單")
    .body(wards.length === 0
      ? "§e目前世界中尚未建立任何 100×100 守護結界。\n\n§7只要在主世界地面種植【紅蘑菇】或【棕色蘑菇】，結界將立即生效（零等待），永久杜絕怪物生成！"
      : `§a全服共登錄 §b${wards.length}§a 個 100×100 守護結界。\n請點選欲操作的結界：`);

  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    form.button(`§e#${i + 1} §6${w.mushroomType || "守護蘑菇"}§r\n[主世界] (${w.x}, ${w.y}, ${w.z})`);
  }

  form.show(player).then((res) => {
    if (res.canceled || !wards[res.selection]) return;
    const selected = wards[res.selection];
    openSingleWardActionMenu(player, selected, res.selection);
  }).catch(() => {});
}

function openSingleWardActionMenu(player, ward, index) {
  const form = new ActionFormData()
    .title(`§6結界 #${index + 1} 管理`)
    .body(`§e結界類型：§6${ward.mushroomType || "蘑菇"}\n§e核心座標：§fX: ${ward.x}, Y: ${ward.y}, Z: ${ward.z}\n§e防護範圍：§b100×100 全域禁怪 & 清除\n§e建立者：§f${ward.ownerName || "建築師"}`)
    .button("§a🚀 傳送至結界核心")
    .button("§e✨ 啟動 10 秒邊界光效預覽")
    .button("§c🗑️ 強制拆除此結界")
    .button("§7⬅️ 返回清單");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === 0) {
      player.teleport({ x: ward.x, y: ward.y + 1, z: ward.z }, { dimension: world.getDimension("overworld") });
      player.sendMessage(`§a[結界管理] 已傳送至結界 #${index + 1} 核心！`);
    } else if (res.selection === 1) {
      startBoundaryPreview(world.getDimension("overworld"), ward.x, ward.y, ward.z, player);
      player.sendMessage("§a已重新啟動 10 秒邊界光效預覽！");
    } else if (res.selection === 2) {
      try {
        let wards = JSON.parse(world.getDynamicProperty("ia:mushroom_wards") || "[]");
        wards = wards.filter(w => w.id !== ward.id);
        world.setDynamicProperty("ia:mushroom_wards", JSON.stringify(wards));
        player.sendMessage("§c已強制拆除該結界！");
      } catch (_) {}
    } else if (res.selection === 3) {
      openMushroomWardMenu(player);
    }
  }).catch(() => {});
}

function openTeleportCoordinatesMenu(player) {
  if (!player || !player.isValid) return;

  const loc = player.location;
  const currentX = Math.round(loc.x);
  const currentY = Math.round(loc.y);
  const currentZ = Math.round(loc.z);

  const dimId = player.dimension.id;
  let defaultDimIndex = 0;
  if (dimId.includes("nether")) defaultDimIndex = 1;
  else if (dimId.includes("the_end") || dimId.includes("end")) defaultDimIndex = 2;

  const form = new ModalFormData()
    .title("§6§l📍 傳送至特定座標")
    .textField("X 座標 (或整串貼上 X Y Z)：", "例如 100 或 100 70 200", { defaultValue: String(currentX) })
    .textField("Y 座標 (高度)：", "例如 70 或 ~", { defaultValue: String(currentY) })
    .textField("Z 座標：", "例如 200 或 ~5", { defaultValue: String(currentZ) })
    .dropdown("目標維度：", ["主世界 (Overworld)", "地獄 / 下界 (Nether)", "終界 (The End)"], { defaultValue: defaultDimIndex });

  form.show(player).then((res) => {
    if (res.canceled) return;
    const [rawX, rawY, rawZ, dimIndex] = res.formValues;

    // 智慧容錯：如果玩家在第一欄直接整串貼上 "100 70 200" 或 "100, 70, 200"
    let targetX = null;
    let targetY = null;
    let targetZ = null;

    const fullStr = String(rawX ?? "").trim();
    const splitCoords = fullStr.split(/[\s,]+/).filter(Boolean);
    if (splitCoords.length >= 3 && !isNaN(parseFloat(splitCoords[0])) && !isNaN(parseFloat(splitCoords[1])) && !isNaN(parseFloat(splitCoords[2]))) {
      targetX = parseFloat(splitCoords[0]);
      targetY = parseFloat(splitCoords[1]);
      targetZ = parseFloat(splitCoords[2]);
    } else {
      const parseCoord = (str, cur) => {
        const s = String(str ?? "").trim();
        if (s === "~" || s === "") return cur;
        if (s.startsWith("~")) {
          const delta = parseFloat(s.slice(1));
          return isNaN(delta) ? cur : cur + delta;
        }
        const val = parseFloat(s);
        return isNaN(val) ? cur : val;
      };
      targetX = parseCoord(rawX, loc.x);
      targetY = parseCoord(rawY, loc.y);
      targetZ = parseCoord(rawZ, loc.z);
    }

    let targetDim = player.dimension;
    try {
      if (dimIndex === 0) targetDim = world.getDimension("overworld");
      else if (dimIndex === 1) targetDim = world.getDimension("nether");
      else if (dimIndex === 2) targetDim = world.getDimension("the_end");
    } catch (_) {}

    try {
      player.teleport({ x: targetX, y: targetY, z: targetZ }, {
        dimension: targetDim,
        checkForBlocks: false,
        keepVelocity: false
      });
      player.sendMessage(`§a[管理員] 已成功傳送至 [${targetDim.id.replace("minecraft:", "")}] X: §e${Math.round(targetX)}§a, Y: §e${Math.round(targetY)}§a, Z: §e${Math.round(targetZ)}§a！`);
      try { player.playSound("portal.travel", { volume: 0.6, pitch: 1.2 }); } catch (_) {}
    } catch (err) {
      player.sendMessage(`§c傳送至座標失敗: ${err}`);
    }
  }).catch((err) => {
    console.warn("[TeleportCoords Error] " + err);
  });
}

function openTeleportToPlayerMenu(player) {
  const others = Array.from(world.getAllPlayers()).filter(p => p !== player);
  if (others.length === 0) {
    player.sendMessage("§c目前伺服器沒有其他在線玩家！");
    return;
  }
  const form = new ActionFormData()
    .title("§6選擇傳送目標")
    .body("請點選您要傳送前往的玩家：");
  
  for (const p of others) {
    const pos = p.location;
    form.button(`§e${p.name}§r\n[${p.dimension.id.replace("minecraft:", "")}] (${Math.round(pos.x)}, ${Math.round(pos.y)}, ${Math.round(pos.z)})`);
  }
  form.show(player).then((res) => {
    if (res.canceled) return;
    const target = others[res.selection];
    if (target && target.isValid) {
      player.teleport(target.location, { dimension: target.dimension });
      player.sendMessage(`§a[管理員] 已傳送至 §e${target.name}§a 身旁！`);
    }
  });
}

function openTeleportPlayerHereMenu(player) {
  const others = Array.from(world.getAllPlayers()).filter(p => p !== player);
  if (others.length === 0) {
    player.sendMessage("§c目前伺服器沒有其他在線玩家！");
    return;
  }
  const form = new ActionFormData()
    .title("§6選擇抓取目標")
    .body("請點選要召喚到您身旁的玩家：");
  
  for (const p of others) {
    form.button(`§e${p.name}`);
  }
  form.show(player).then((res) => {
    if (res.canceled) return;
    const target = others[res.selection];
    if (target && target.isValid) {
      target.teleport(player.location, { dimension: player.dimension });
      player.sendMessage(`§a[管理員] 已將 §e${target.name}§a 傳送到您身旁！`);
      target.sendMessage("§e[管理員] 您已被管理員傳送！");
    }
  });
}

// -------------------------------------------------------------
// 1. 玩家登入/重生歡迎提示
// -------------------------------------------------------------
if (world.afterEvents?.playerSpawn) {
  world.afterEvents.playerSpawn.subscribe((ev) => {
    const player = ev.player;
    if (!isPlayerAdmin(player)) return;
    system.run(() => {
      player.sendMessage("§6================================================§r");
      player.sendMessage("§a👑 歡迎管理者 §e" + player.name + "§a！管理系統已就緒 (成就有效)§r");
      player.sendMessage("§e• 【實體控制台】手持 §b木棒 (Stick)§e 或 §b指南針§e 潛行右鍵，立即開啟圖形化選單！");
      player.sendMessage("§e• 【聊天免斜線】對話框直接輸入（§c請勿打斜線 /§e）：");
      player.sendMessage("  §bmenu§f: 打開控制台 | §bc§f: 創造模式 | §bs§f: 生存模式 | §bsp§f: 旁觀穿牆");
      player.sendMessage("  §bday§f: 白天 | §bnight§f: 夜晚 | §bclear§f: 晴天 | §bheal§f: 補滿血食 | §bgod§f: 無敵");
      player.sendMessage("  §b伐木 §e<數量>§f: AI 代理用你的角色自動伐木 | §b伐木停§f: 停止");
      player.sendMessage("§7(※ 直接打指令英文字母即可，系統會自動靜默執行，不擋成就)§r");
      player.sendMessage("§6================================================§r");
    });
  });
}

// -------------------------------------------------------------
// 2. 揮手觸發 (手持木棒/指南針 潛行揮手/左鍵揮動即開選單)
// -------------------------------------------------------------
if (world.afterEvents?.playerSwingStart) {
  world.afterEvents.playerSwingStart.subscribe((ev) => {
    const player = ev.player;
    if (!isPlayerAdmin(player)) return;
    if (!player.isSneaking) return;
    try {
      const equippable = player.getComponent("minecraft:equippable");
      const main = equippable?.getEquipment(EquipmentSlot?.Mainhand ?? "Mainhand");
      const id = main?.typeId ?? "";
      if (id === "minecraft:stick" || id === "minecraft:compass" || id === "minecraft:clock" || id === "minecraft:feather") {
        system.run(() => {
          openAdminMenu(player);
        });
      }
    } catch (_) {}
  });
}

// -------------------------------------------------------------
// 3. 物品使用觸發 (潛行 + 右鍵使用 指南針 或 木棒)
// -------------------------------------------------------------
if (world.afterEvents?.itemUse) {
  world.afterEvents.itemUse.subscribe((ev) => {
    const player = ev.source;
    if (!isPlayerAdmin(player)) return;
    const item = ev.itemStack;
    if (!item) return;
    const id = item.typeId;
    if (id === "minecraft:compass" || id === "minecraft:clock" || id === "minecraft:stick" || id === "minecraft:feather") {
      if (player.isSneaking) {
        system.run(() => {
          openAdminMenu(player);
        });
      }
    }
  });
}

// -------------------------------------------------------------
// 4. 方塊互動觸發 (手持木棒/指南針 潛行點擊任何方塊)
// -------------------------------------------------------------
if (world.afterEvents?.playerInteractWithBlock) {
  world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
    const player = ev.player;
    if (!isPlayerAdmin(player)) return;
    const item = ev.itemStack;
    if (!item) return;
    const id = item.typeId;
    if (id === "minecraft:stick" || id === "minecraft:compass" || id === "minecraft:clock" || id === "minecraft:feather") {
      if (player.isSneaking) {
        system.run(() => {
          openAdminMenu(player);
        });
      }
    }
  });
}

// -------------------------------------------------------------
// 5. /scriptevent 觸發 (/scriptevent admin:menu 等)
// -------------------------------------------------------------
if (system.afterEvents?.scriptEventReceive) {
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    const id = ev.id.toLowerCase();
    if (!id.startsWith("admin:") && !id.startsWith("a:")) return;

    const player = ev.sourceEntity;
    if (!player || !isPlayerAdmin(player)) return;

    const action = id.split(":")[1] || "";
    system.run(() => {
      switch (action) {
        case "menu": openAdminMenu(player); break;
        case "c":
        case "creative": setPlayerGameMode(player, "c"); break;
        case "s":
        case "survival": setPlayerGameMode(player, "s"); break;
        case "sp":
        case "spectator": setPlayerGameMode(player, "sp"); break;
        case "day": setWorldTime(1000); player.sendMessage("§a[管理員] 時間已設為 白天"); break;
        case "night": setWorldTime(13000); player.sendMessage("§a[管理員] 時間已設為 夜晚"); break;
        case "clear": setDimensionWeather(player.dimension, "clear"); player.sendMessage("§a[管理員] 天氣已設為 晴天"); break;
        case "heal": healPlayer(player); break;
        case "god": toggleGodMode(player); break;
        case "nv": toggleNightVision(player); break;
        case "spawn": teleportSpawn(player); break;
      }
    });
  });
}

// -------------------------------------------------------------
// 5.5. 聊天對話快捷觸發 (免打斜線 / 免作弊權限 / 100% 不擋成就)
// -------------------------------------------------------------
// -------------------------------------------------------------
// 5.5. 聊天對話快捷觸發 (免打斜線 / 免作弊權限 / 100% 不擋成就)
// -------------------------------------------------------------
function handleAdminChatCommand(player, text) {
  let clean = text.trim();
  // 移除常見的前綴符號 (如 !、.、/ 或 #)
  if (clean.startsWith("!") || clean.startsWith(".") || clean.startsWith("/") || clean.startsWith("#")) {
    clean = clean.slice(1).trim();
  }
  const parts = clean.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);

  if (cmd === "menu" || cmd === "選單" || cmd === "ia:menu") {
    if (isOwnerAccount(player)) {
      openAdminMenu(player);
    } else {
      player.sendMessage("§c此選單指令僅限 主人 帳號專用。如需開啟全球交易所請輸入 /ah。");
    }
    return true;
  }
  if (cmd === "clean" || cmd === "lag" || cmd === "optimize" || cmd === "優化" || cmd === "防卡" || cmd === "清理" || cmd === "ia:clean" || cmd === "ia:lag") {
    executeServerLagCleanup(player);
    return true;
  }
  if (cmd === "report" || cmd === "telegram" || cmd === "analytics" || cmd === "報表" || cmd === "分析" || cmd === "ia:report") {
    generateHourlyReport(true);
    player.sendMessage("§a[分析系統] 已即刻生成數據報告並觸發 Telegram 機器人推播！");
    return true;
  }
  if (cmd === "eco" || cmd === "國庫" || cmd === "ia:eco" || cmd === "treasury") {
    const eco = globalThis.__ia_economy;
    const reserve = eco?.getTreasuryReserve ? eco.getTreasuryReserve() : 0;
    const fishing = eco?.getFishingMintedTotal ? eco.getFishingMintedTotal() : 0;
    player.sendMessage(
      `§6§l╔════════════════════════════════════════════════╗\n` +
      `§e  🏦  §6§l【伺服器國庫即時報表】§e  🏦\n` +
      `§f  國庫儲備餘額：§6§l${reserve.toLocaleString()}§r §e/ 5,000,000 金幣\n` +
      `§f  釣魚貨幣供給：§c§l🔥 +${fishing.toLocaleString()}§r §c金幣 (深海尋寶憑空印鈔)\n` +
      `§7  • 輸入 /ia:menu 或 /ah 打開交易所選單查看完整帳本\n` +
      `§6§l╚════════════════════════════════════════════════╝§r`
    );
    return true;
  }
  if (cmd === "c" || cmd === "creative" || cmd === "創造" || (cmd === "gamemode" && (args[0] === "c" || args[0] === "creative" || args[0] === "1"))) {
    setPlayerGameMode(player, "c");
    return true;
  }
  if (cmd === "s" || cmd === "survival" || cmd === "生存" || (cmd === "gamemode" && (args[0] === "s" || args[0] === "survival" || args[0] === "0"))) {
    setPlayerGameMode(player, "s");
    return true;
  }
  if (cmd === "sp" || cmd === "spectator" || cmd === "旁觀" || (cmd === "gamemode" && (args[0] === "sp" || args[0] === "spectator" || args[0] === "3"))) {
    setPlayerGameMode(player, "sp");
    return true;
  }
  if (cmd === "a" || cmd === "adventure" || cmd === "冒險" || (cmd === "gamemode" && (args[0] === "a" || args[0] === "adventure" || args[0] === "2"))) {
    setPlayerGameMode(player, "a");
    return true;
  }
  if (cmd === "day" || cmd === "白天" || (cmd === "time" && (args[0] === "day" || (args[0] === "set" && args[1] === "day")))) {
    setWorldTime(1000);
    player.sendMessage("§a[管理員] 時間已設為 白天 (1000)");
    return true;
  }
  if (cmd === "night" || cmd === "晚上" || cmd === "夜晚" || (cmd === "time" && (args[0] === "night" || (args[0] === "set" && args[1] === "night")))) {
    setWorldTime(13000);
    player.sendMessage("§a[管理員] 時間已設為 夜晚 (13000)");
    return true;
  }
  if (cmd === "weather") {
    const wType = args[0] ? args[0].toLowerCase() : "clear";
    setDimensionWeather(player.dimension, wType);
    player.sendMessage(`§a[管理員] 天氣已切換為 ${wType}`);
    return true;
  }
  if (cmd === "clear" || cmd === "晴天") {
    setDimensionWeather(player.dimension, "clear");
    player.sendMessage("§a[管理員] 天氣已設為 晴天");
    return true;
  }
  if (cmd === "heal" || cmd === "補血" || cmd === "治療") {
    healPlayer(player);
    return true;
  }
  if (cmd === "god" || cmd === "無敵") {
    toggleGodMode(player);
    return true;
  }
  if (cmd === "nv" || cmd === "夜視") {
    toggleNightVision(player);
    return true;
  }
  if (cmd === "spawn" || cmd === "回城" || cmd === "出生點") {
    teleportSpawn(player);
    return true;
  }
  if (cmd === "tp" || cmd === "teleport" || cmd === "tppos" || cmd === "傳送" || cmd === "goto" || cmd === "to") {
    if (args.length === 0 || cmd === "tppos") {
      openTeleportCoordinatesMenu(player);
      return true;
    }

    // 支援逗號與不規則空格: tp 100, 70, 200 或 tp 100,70,200 或 tp 100 70 200
    const joinedArgs = args.join(" ").replace(/,/g, " ");
    const cArgs = joinedArgs.split(/\s+/).filter(Boolean);

    if (cArgs[0] && (cArgs[0].toLowerCase() === "@s" || cArgs[0].toLowerCase() === player.name.toLowerCase())) {
      cArgs.shift();
    }

    const parseCoord = (str, cur) => {
      const s = String(str || "").trim();
      if (s === "~") return cur;
      if (s.startsWith("~")) {
        const delta = parseFloat(s.slice(1));
        return isNaN(delta) ? cur : cur + delta;
      }
      const val = parseFloat(s);
      return isNaN(val) ? null : val;
    };

    // 1. 判斷是否為 3 個座標: tp <X> <Y> <Z> (例如: tp 100 70 200 或 tp ~ ~10 ~)
    if (cArgs.length >= 3 && !isNaN(parseFloat(cArgs[0])) && !isNaN(parseFloat(cArgs[1])) && !isNaN(parseFloat(cArgs[2]))) {
      const cur = player.location;
      const x = parseCoord(cArgs[0], cur.x);
      const y = parseCoord(cArgs[1], cur.y);
      const z = parseCoord(cArgs[2], cur.z);

      if (x !== null && y !== null && z !== null) {
        try {
          player.teleport({ x, y, z }, {
            dimension: player.dimension,
            checkForBlocks: false,
            keepVelocity: false
          });
          player.sendMessage(`§a[管理員] 已成功傳送至座標: §eX: ${Math.round(x)}, Y: ${Math.round(y)}, Z: ${Math.round(z)}§a！`);
          try { player.playSound("portal.travel", { volume: 0.6, pitch: 1.2 }); } catch (_) {}
        } catch (err) {
          player.sendMessage(`§c傳送至座標失敗: ${err}`);
        }
        return true;
      }
    }

    // 2. 判斷是否為 2 個座標: tp <X> <Z> (自動維持當前高度)
    if (cArgs.length === 2 && !isNaN(parseFloat(cArgs[0])) && !isNaN(parseFloat(cArgs[1]))) {
      const cur = player.location;
      const x = parseCoord(cArgs[0], cur.x);
      const z = parseCoord(cArgs[1], cur.z);

      if (x !== null && z !== null) {
        try {
          player.teleport({ x, y: cur.y, z }, {
            dimension: player.dimension,
            checkForBlocks: false,
            keepVelocity: false
          });
          player.sendMessage(`§a[管理員] 已成功傳送至座標: §eX: ${Math.round(x)}, Y: ${Math.round(cur.y)}, Z: ${Math.round(z)}§a！`);
          try { player.playSound("portal.travel", { volume: 0.6, pitch: 1.2 }); } catch (_) {}
        } catch (err) {
          player.sendMessage(`§c傳送至座標失敗: ${err}`);
        }
        return true;
      }
    }

    // 3. 尋找在線玩家傳送: tp <玩家名稱>
    const targetName = args.join(" ").toLowerCase().trim();
    let found = null;
    for (const p of world.getAllPlayers()) {
      if (p.name.toLowerCase().trim() === targetName || p.name.toLowerCase().includes(targetName)) {
        found = p;
        break;
      }
    }
    if (found && found !== player) {
      player.teleport(found.location, {
        dimension: found.dimension,
        checkForBlocks: false,
        keepVelocity: false
      });
      player.sendMessage(`§a[管理員] 已傳送至玩家 §e${found.name}§a 身旁！`);
      try { player.playSound("portal.travel", { volume: 0.6, pitch: 1.2 }); } catch (_) {}
    } else {
      player.sendMessage(`§c找不到玩家或座標格式不符: §e${args.join(" ")}§r\n§7💡 座標傳送範例: §btp 100 70 200§7 或在聊天框輸入 §btppos§7 / §bmenu§7 開啟介面。`);
    }
    return true;
  }
  if (cmd === "give") {
    if (args.length === 0) {
      player.sendMessage("§e用法: give <物品ID> [數量] (例如: give diamond 64)");
      return true;
    }
    let itemId = args[0];
    if (!itemId.includes(":")) {
      itemId = "minecraft:" + itemId;
    }
    const amount = args[1] ? Math.max(1, Math.min(64, parseInt(args[1]) || 1)) : 1;
    try {
      const itemStack = new mc.ItemStack(itemId, amount);
      const inv = player.getComponent("inventory")?.container;
      if (inv) {
        inv.addItem(itemStack);
        player.sendMessage(`§a[管理員] 已給予 §e${itemId} x${amount}§a！`);
      }
    } catch (err) {
      player.sendMessage(`§c給予物品失敗 (請確認物品ID是否正確): ${itemId}`);
    }
    return true;
  }

  return false;
}

function canHandleAdminChatCommand(text) {
  let clean = (text || "").trim();
  if (clean.startsWith("!") || clean.startsWith(".") || clean.startsWith("/") || clean.startsWith("#")) {
    clean = clean.slice(1).trim();
  }
  const parts = clean.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const known = [
    "menu", "選單", "ia:menu", "a:menu", "admin:menu",
    "clean", "lag", "optimize", "優化", "防卡", "清理", "ia:clean", "ia:lag",
    "c", "creative", "創造",
    "s", "survival", "生存",
    "sp", "spectator", "旁觀",
    "a", "adventure", "冒險",
    "gamemode",
    "day", "白天",
    "night", "晚上", "夜晚",
    "time",
    "weather", "clear", "晴天",
    "heal", "補血", "治療",
    "god", "無敵",
    "nv", "夜視",
    "spawn", "回城", "出生點",
    "eco", "國庫", "ia:eco", "treasury",
    "tp", "teleport", "tppos", "傳送", "goto", "to", "pos", "give"
  ];
  return known.includes(cmd);
}

if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const raw = (ev.message || "").trim();
    const player = ev.sender;
    if (!player || !player.isValid) return;

    const clean = raw.replace(/^[\/!\.]/, "").toLowerCase().trim();
    if (clean === "menu" || clean === "選單") {
      ev.cancel = true;
      system.run(() => {
        if (isOwnerAccount(player)) {
          openAdminMenu(player);
        } else {
          player.sendMessage("§c此選單指令僅限 主人 帳號專用。如需開啟全球交易所請輸入 /ah。");
        }
      });
      return;
    }

    if (clean === "ah" || clean === "market" || clean === "shop" || clean === "交易所" || clean === "拍賣行") {
      ev.cancel = true;
      system.run(() => {
        openMarketMainMenu(player);
      });
      return;
    }

    if (!isPlayerAdmin(player)) return;

    if (canHandleAdminChatCommand(raw)) {
      ev.cancel = true; // 靜默攔截，不廣播到公頻
      system.run(() => {
        handleAdminChatCommand(player, raw);
      });
    }
  });
}

// -------------------------------------------------------------
// 6. CustomCommandRegistry 註冊官方 Slash 指令 (cheatsRequired: false)
// -------------------------------------------------------------
if (system.beforeEvents?.startup) {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    if (!customCommandRegistry || typeof customCommandRegistry.registerCommand !== "function") {
      console.warn("[AdminCommands] customCommandRegistry 未提供 registerCommand");
      return;
    }

    const commandList = [
      {
        name: "ia:menu",
        desc: "打開伺服器選單與管理控制台 (主人 專用)",
        action: (p) => {
          if (isOwnerAccount(p)) {
            openAdminMenu(p);
          } else {
            p.sendMessage("§c此選單指令僅限 主人 帳號專用。如需開啟全球交易所請輸入 /ah。");
          }
        },
        adminOnly: false
      },
      {
        name: "ia:eco",
        desc: "查看伺服器國庫即時儲備與釣魚印鈔貨幣供給量報表",
        action: (p) => {
          const eco = globalThis.__ia_economy;
          const reserve = eco?.getTreasuryReserve ? eco.getTreasuryReserve() : 0;
          const fishing = eco?.getFishingMintedTotal ? eco.getFishingMintedTotal() : 0;
          p.sendMessage(
            `§6§l╔════════════════════════════════════════════════╗\n` +
            `§e  🏦  §6§l【伺服器國庫即時報表】§e  🏦\n` +
            `§f  國庫儲備餘額：§6§l${reserve.toLocaleString()}§r §e/ 5,000,000 金幣\n` +
            `§f  釣魚貨幣供給：§c§l🔥 +${fishing.toLocaleString()}§r §c金幣 (深海尋寶憑空印鈔)\n` +
            `§7  • 輸入 /ia:menu 或 /ah 打開交易所選單查看完整帳本\n` +
            `§6§l╚════════════════════════════════════════════════╝§r`
          );
        },
        adminOnly: false
      },
      { name: "ia:c", desc: "切換為創造模式 (無損成就)", action: (p) => setPlayerGameMode(p, "c") },
      { name: "ia:s", desc: "切換為生存模式", action: (p) => setPlayerGameMode(p, "s") },
      { name: "ia:sp", desc: "切換為旁觀模式 (穿牆觀察)", action: (p) => setPlayerGameMode(p, "sp") },
      { name: "ia:sort", desc: "一鍵整理背包或面前的箱子 (堆疊並排)", action: (p, arg) => handleSortCommand(p, arg), adminOnly: false },
      { name: "ia:day", desc: "將時間設定為白天", action: (p) => { setWorldTime(1000); p.sendMessage("§a[管理員] 時間已設為 白天"); } },
      { name: "ia:night", desc: "將時間設定為夜晚", action: (p) => { setWorldTime(13000); p.sendMessage("§a[管理員] 時間已設為 夜晚"); } },
      { name: "ia:sunny", desc: "將天氣切換為晴天", action: (p) => { setDimensionWeather(p.dimension, "clear"); p.sendMessage("§a[管理員] 天氣已設為 晴天"); } },
      { name: "ia:heal", desc: "補滿生命與飽食並清除負面", action: (p) => healPlayer(p) },
      { name: "ia:god", desc: "開關無敵模式", action: (p) => toggleGodMode(p) },
      { name: "ia:nv", desc: "開關永久夜視", action: (p) => toggleNightVision(p) },
      { name: "ia:spawn", desc: "傳送至世界出生點", action: (p) => teleportSpawn(p) },
      { name: "ia:goto", desc: "傳送至特定座標或玩家 (/ia:goto X Y Z 或直接開啟介面)", action: (p, arg) => {
        const paramStr = typeof arg === "string" ? arg : (arg?.params || arg?.mode || "");
        if (paramStr.trim()) {
          handleAdminChatCommand(p, "tp " + paramStr.trim());
        } else {
          openTeleportCoordinatesMenu(p);
        }
      }},
      { name: "ia:tppos", desc: "打開座標傳送介面", action: (p) => openTeleportCoordinatesMenu(p) },
      { name: "ia:clean", desc: "清除浮空經驗球與過量雜物掉落物，優化伺服器防卡", action: (p) => executeServerLagCleanup(p) },
      { name: "ia:lag", desc: "伺服器防卡優化清理", action: (p) => executeServerLagCleanup(p) },
      { name: "ia:chop", desc: "AI 玩家代理：用你自己的角色開始自動伐木", action: (p) => startAiPlayerWoodcutting(p, {}) },
      { name: "ia:botstop", desc: "AI 玩家代理：停止自動伐木", action: (p) => stopAiPlayerWoodcutting("玩家指令停止") },
      { name: "ia:aimenu", desc: "打開 AI 玩家代理快捷選單", action: (p) => openAiPlayerMenu(p) }
    ];

    for (const cmd of commandList) {
      try {
        const cmdConfig = {
          name: cmd.name,
          description: cmd.desc,
          permissionLevel: CommandPermissionLevel?.Any ?? 0,
          cheatsRequired: false // 關鍵：即使關閉作弊依然可以執行！
        };

        if ((cmd.name === "ia:sort" || cmd.name === "a:sort" || cmd.name === "ia:goto") && mc.CustomCommandParamType?.String !== undefined) {
          cmdConfig.optionalParameters = [
            { name: "params", type: mc.CustomCommandParamType.String }
          ];
        }

        customCommandRegistry.registerCommand(cmdConfig, (origin, arg) => {
          const p = origin.sourceEntity || origin.entity;
          if (cmd.adminOnly !== false && (!p || !isPlayerAdmin(p))) {
            if (p) p.sendMessage("§c您沒有權限使用此管理員指令。");
            return { status: CustomCommandStatus?.Failure ?? 1 };
          }
          system.run(() => {
            cmd.action(p, arg);
          });
          return { status: CustomCommandStatus?.Success ?? 0 };
        });
      } catch (e) {
        // /reload 時 BDS 不允許變更既有指令參數；第一次載入已註冊，保留舊版即可。
        const msg = String(e);
        if (!(msg.includes("cannot change parameters") && msg.includes("during reload"))) {
          console.warn(`[AdminCommands] 註冊指令 ${cmd.name} 失敗: ` + e);
        }
      }
    }
    console.warn("[AdminCommands] 官方 Slash 指令 (含 cheatsRequired: false) 註冊完成！");
  });
}
