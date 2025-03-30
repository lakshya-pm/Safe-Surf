# Safe Surf Browser Extension

A privacy-focused browser extension that blocks trackers, ads, and protects against malicious websites. Now with community-based reporting!

## Features

- **Ad & Tracker Blocking**: Automatically detects and blocks ads and tracking scripts
- **Visual Security Indicators**: Color-coded UI shows site safety status at a glance
- **Real-time Protection**: Continuously scans pages for new threats
- **Malicious Site Detection**: Warns users about potentially harmful websites
- **Performance Optimized**: Low resource usage through Chrome's declarativeNetRequest API
- **Community-based Reporting**: Users can report unsafe websites to warn others

## Project Structure

This project consists of two main components:

### 1. Browser Extension
- Chrome extension built with Manifest V3
- Located in the root directory

### 2. Community Reports Server
- Node.js/Express backend with MongoDB
- Located in the `/server` directory

## Installation and Setup

### Extension Setup
1. Download the extension files
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" in the top-right corner
4. Click "Load unpacked" and select the extension folder
5. The Safe Surf icon should appear in your toolbar

### Server Setup
1. Navigate to the `server` directory
2. Install dependencies: `npm install`
3. Configure environment variables: Copy `.env.example` to `.env` and update values
4. Start the server: `npm run dev` or use PM2 for production 

## Usage

- The extension works automatically in the background
- Green icon = safe site
- Yellow icon = trackers detected and blocked
- Red icon = potentially malicious site
- Click the extension icon to see detailed statistics
- Use the "Report This Website" button to submit community reports

## Development

### Extension Development
- The main extension files are in the root directory
- `background.js` - Background service worker
- `content.js` - Page content script
- `popup.html/js` - Extension popup UI
- `rules.json` - Request blocking rules

### Server Development
- Located in the `/server` directory
- `index.js` - Main server entry point
- `/models` - MongoDB data models
- `/routes` - API route definitions

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for detailed deployment instructions for both the server and extension.

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Technical Overview

- Built using Manifest V3 for Chrome extensions
- Uses declarativeNetRequest API for efficient request blocking
- Implements content scripts for DOM-based ad removal
- Node.js backend server for community reports database
- MongoDB for storing report data
- See individual component READMEs for more details

## Files Overview

- `manifest.json`: Extension configuration
- `background.js`: Background service worker ([details](BACKGROUND_README.md))
- `content.js`: Page content script ([details](CONTENT_README.md))
- `popup.html` & `popup.js`: Extension popup UI ([details](POPUP_README.md))
- `rules.json`: Request blocking rules ([details](RULES_README.md))
- `styles.css`: Extension styling
- `icon.png`: Extension icon
- `EXECUTION_FLOW.md`: Detailed execution flow explanation
- `server/`: Community reporting backend ([details](server/README.md))
- `DEPLOYMENT.md`: Deployment guide for the extension and server 