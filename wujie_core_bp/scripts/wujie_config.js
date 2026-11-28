// wujie_core configuration (MIT). Fill these in for your own server; empty values switch the related features off.
//   owner     : the main admin's gamertag (can open the admin menus, gets the AI-companion controls)
//   admins    : extra admin gamertags
//   botName   : gamertag of an AI / bot player account if you run one (the "大肥魚" features), else ""
//   webmapUrl : URL of a web map if you host one, else ""
globalThis.__WJ = Object.assign({ owner: "", admins: [], botName: "", webmapUrl: "" }, globalThis.__WJ || {});
export const WJ = globalThis.__WJ;
