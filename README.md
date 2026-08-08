# Nishika Khata Book

Nishika Creation ke liye personalised udhaar-khata PWA — parties, sale/payment/return entries, date-wise sales, WhatsApp balance share, aur JSON backup. Koi server/database nahi — sara data phone ke browser mein (localStorage) hi rehta hai.

## GitHub par deploy karna

1. Is poore folder ko ek naye GitHub repo mein upload/push karo.
2. Repo → **Settings → Pages** kholo.
3. **Source** mein `main` branch aur `/ (root)` select karke Save karo.
4. Kuch minute baad `https://<username>.github.io/<repo-name>/` par app live ho jayega.

Redeploy karte waqt bas naye files usi repo mein push kar dena — service worker network-first hai, so update turant dikh jayega.

## iPhone home screen par install karna

1. Upar wala GitHub Pages link Safari mein kholo (Chrome se nahi — iOS pe "Add to Home Screen" sirf Safari mein sahi kaam karta hai).
2. Share button (box + upward arrow) dabao.
3. **"Add to Home Screen"** choose karo → Add.
4. Ab home screen se app icon se seedha full-screen khulega, jaise koi normal app.

## Data safety

- Har phone/browser ka data alag hota hai — agar naya phone lo ya browser data clear ho jaye, to purana data nahi milega.
- Isliye **Settings → Export** se regularly JSON backup nikalte raho (WhatsApp/Drive pe save kar sakte ho), aur zarurat par **Import** se wapas load kar sakte ho.

## Features

- Parties (debtors) add/edit/delete, mobile number ke saath
- Sale / Cash Jama / Goods Return — teen alag entry types, har party ka running balance
- Party ka khata (passbook-style ledger) date-wise, running balance ke saath
- Ek tap mein WhatsApp par balance bhejna (message edit bhi kar sakte ho bhejne se pehle)
- Date-wise Sales list (Aaj / Hafta / Mahina / Sab) total ke saath
- Poore data ka JSON Export/Import
- Firm/owner naam Settings se badal sakte ho
