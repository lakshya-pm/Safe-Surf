# Safe Surf Extension: Execution Flow

This document explains the sequence of operations and interactions between different components of the Safe Surf extension.

## Extension Lifecycle

### Installation & Startup

1. **Extension Installation**:
   - Chrome loads `manifest.json` to register permissions and scripts
   - Extension icon appears in browser toolbar

2. **Background Initialization**:
   - `background.js` service worker starts
   - Storage is initialized for tracking statistics
   - Blocking rules from `rules.json` are loaded and deployed to Chrome's filtering engine
   - Event listeners are set up for tracking blocked requests

3. **Initial State**:
   - Extension is ready to protect browsing
   - Statistics counters set to initial values (or loaded from storage)

## Core Protection Flow

### Request Blocking Process

1. **Chrome Makes Web Request**:
   - User navigates to a website
   - Browser prepares to make network requests

2. **declarativeNetRequest Filter**:
   - Chrome checks all outgoing requests against loaded rules
   - Matching requests (trackers, ads) are automatically blocked
   - Blocking happens at the browser level before JavaScript executes

3. **Rule Match Notification**:
   - `chrome.declarativeNetRequest.onRuleMatchedDebug` event fires
   - `background.js` increments statistics counter
   - Data is stored in Chrome storage for persistence

4. **Cross-tab Updates**:
   - Background script broadcasts statistics updates
   - All open tabs have their counters updated

### Content Script Operation

1. **Page Load**:
   - When a page is loaded, Chrome injects `content.js`
   - Script establishes connection with background service worker

2. **UI Element Creation**:
   - Content script creates status indicator in the corner of the page
   - Initially shows "Checking..." status

3. **Security Analysis**:
   - Content script requests security analysis from background script
   - Sends the current URL via message passing
   - Background script checks URL against malicious patterns

4. **Direct Page Scanning**:
   - Content script scans page DOM for tracker domains
   - Checks scripts, images, iframes for known tracker URLs
   - Identifies potential threats within page content

5. **Pattern-Based Ad Blocking**:
   - Content script uses CSS and DOM manipulation to hide ads
   - Blocks ads based on common naming patterns
   - Removes ad-related scripts

6. **Visual Status Updates**:
   - Status indicator updates based on combined security analysis
   - Green for safe, Yellow for trackers, Red for dangerous sites
   - Warning banner appears for high-risk sites

7. **Continuous Monitoring**:
   - MutationObserver watches for dynamically added content
   - Periodic rescans occur every 10 seconds
   - New threats are identified and blocked in real-time

### User Interaction Flow

1. **Icon Click**:
   - User clicks extension icon in toolbar
   - Chrome loads `popup.html` and `popup.js`

2. **Popup Initialization**:
   - Popup requests current statistics from background script
   - Retrieves security status for the active tab
   - Displays information in a user-friendly interface

3. **Control Actions**:
   - User can click "Refresh Stats" button
   - Popup sends refresh command to background script
   - Background updates statistics and sends to all tabs
   - Status indicators update with new information

## Data Flow Diagram

```
┌─────────────────┐      ┌─────────────────┐      ┌─────────────────┐
│                 │      │                 │      │                 │
│  manifest.json  │───►  │  background.js  │◄───► │    rules.json   │
│                 │      │                 │      │                 │
└─────────────────┘      └────────┬────────┘      └─────────────────┘
                                   │
                                   │ Chrome Messaging API
                                   │
                         ┌─────────▼─────────┐
                         │                   │
┌─────────────────┐      │    content.js     │      ┌─────────────────┐
│                 │      │    (per tab)      │      │                 │
│    popup.js     │◄───► │                   │◄───► │    styles.css   │
│                 │      │                   │      │                 │
└─────────────────┘      └───────────────────┘      └─────────────────┘
```

## Implementation Details

### Background to Content Script Communication

Messages include:
- Security status updates
- Tracker blocking notifications
- Statistics broadcasts

### Content Script to Background Communication

Messages include:
- Security check requests
- Ping messages to verify connection
- Update requests for statistics

### Popup to Background Communication

Messages include:
- Requests for current statistics
- Commands to refresh protection
- Tab-specific information queries

## Error Handling & Recovery

1. **Connection Issues**:
   - Content script retries connection every second
   - Background worker restores state from storage on restart

2. **Rule Deployment Failures**:
   - Background script implements error catching
   - Falls back to previous rules if update fails

3. **Extension Context Invalidation**:
   - Content script gracefully handles browser tab refreshes
   - Safely disconnects when extension is updated/reloaded

## Performance Considerations

- Background service worker has minimal CPU/memory footprint
- Content script uses efficient selectors and event delegation
- declarativeNetRequest performs blocking at native browser level
- MutationObserver is configured to minimize performance impact 