# Pharmacy QMS (Kaunter 2 & Kaunter 3 Farmasi)

A lightweight Queue Management System with real-time mobile calling and a Host display that announces patient numbers in **Bahasa Melayu** through a connected **Bluetooth speaker**.

## Folder Structure
- `server.js` — Zero-dependency Node.js server (HTTP + Server-Sent Events)
- `start-qms.bat` — One-click Windows launcher
- `public/index.html` & `public/app.js` — Mobile Caller interface (select **Kaunter 2 Farmasi** or **Kaunter 3 Farmasi**, enter number manually)
- `public/host.html` & `public/host.js` — Host display & Bluetooth speaker audio queue (Malay TTS + chime)
- `public/styles.css` — Shared styling

## Quick Start
1. Double-click `start-qms.bat` (or run `node server.js`).
2. **Host Device** (connected to Bluetooth speaker): open `http://<LAN-IP>:3000/host` and tap **Enable Host Audio**.
3. **Staff Phones**: open `http://<LAN-IP>:3000` on the same Wi-Fi, choose **Kaunter 2 Farmasi** or **Kaunter 3 Farmasi**, key in the number, and tap **Call Number (Panggil)**.
