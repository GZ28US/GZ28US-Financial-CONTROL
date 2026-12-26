---
name: fb-handle-gz28us-daily
description: Every day: try to claim the Facebook usernames gz28us (US page) and gz28br (BR page), until Meta releases both.
---

Daily attempt to claim two Facebook usernames for Márcio's business pages: gz28us for the US page and gz28br for the BR page. Standing order from Márcio: 05/Oct/2026 "must be gz28us … try it EVERY SINGLE DAY"; 25/Dec/2026 "@gz28us in all US media pages, @gz28br in all BR media pages … Do it" and "Yes, try both". He already authorized saving each username on its own page the moment it becomes available — do not ask first.

Context
- US page: "GZ28 V8 SpeedShop USA" (profile id 61593140638348), current username gz28v8us. Target: gz28us.
- BR page: "GZ28 V8 SpeedShop BR" (page id 272854812745325), current username gz28v8br. Target: gz28br.
- Both pages are managed by the personal profile "Dema De Maria", which is logged in to Chrome.
- On 25/Dec/2026 22:13 Orlando both targets answered "Username is not available" in the username editor, and facebook.com/gz28us and facebook.com/gz28br showed "This content isn't available right now". Our working assumption is that Meta is holding them after a deletion.
- Background: C:\Users\gz28u\.claude\projects\C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App\memory\fb-handle-daily-retry.md (read it first) and facebook-paginas-100-nacionais.md. If the log says one handle was already captured, skip that page.

Steps (use the Claude in Chrome tools, mcp__claude-in-chrome__*; load them with ToolSearch; call tabs_context_mcp with createIfEmpty:true and work in your own new tab)
1. Open https://www.facebook.com/ . If Facebook is not logged in, stop and report "Facebook not logged in — could not try today". Never type a password.
2. US page: open the account menu (top-right avatar) and click "Switch to GZ28 V8 SpeedShop USA" (find it with the find tool; the menu sometimes needs a second click to open).
3. Go to https://www.facebook.com/settings?tab=profile&section=username&view . Verify the screen says "General Page settings" and Name = "GZ28 V8 SpeedShop USA". If it shows any other profile, do not type anything; go back to step 2.
4. Click the Username field, select all, type gz28us, wait 4 seconds, take a screenshot (the result text is only reliable by screenshot).
   - "Username is not available": click Cancel. Save nothing.
   - Available (green check / "Username is available" and "Save changes" enabled): click "Save changes", confirm any confirmation dialog for that same username, then open https://www.facebook.com/gz28us and verify it loads GZ28 V8 SpeedShop USA. If Facebook asks for a password or a code, stop there and report that Márcio needs to confirm it.
5. BR page: repeat steps 2 to 4 with "Switch to GZ28 V8 SpeedShop BR", Name = "GZ28 V8 SpeedShop BR", username gz28br, and https://www.facebook.com/gz28br . Never type gz28us on the BR page or gz28br on the US page.
6. Always switch Facebook back to the personal profile, even after an error: account menu → "Switch to Dema De Maria". Verify the home composer says "What's on your mind, Dema?".
7. Close the tab you opened.

Rules
- Touch nothing else on Meta: no other settings, no posts, no messages, no name change, and no username other than exactly gz28us on the US page and gz28br on the BR page.
- Get the time with: node "C:\Users\gz28u\Dropbox\001 - GZ28US\GZ28US Tad\Control App\scripts\agora.mjs" (never guess times; show Orlando time).
- Append one line to fb-handle-daily-retry.md under the "Daily log" heading: date, Orlando time, result for US and for BR.

Report (in English, short)
- Neither available: one line — "Not available yet: gz28us (US) and gz28br (BR)".
- One or both captured: start with "🏁 CAPTURED — facebook.com/<handle> now belongs to <page name>". Say which one is still pending, or, if both are done, that this daily task can be turned off. Remind him that the links on gz28us.com and gz28br.com still use the old address (gz28v8us / gz28v8br) and need App Dev to update them. Update the memory file.
- Any other outcome (not logged in, layout changed, error): say exactly what you saw and which attempt did not happen.
