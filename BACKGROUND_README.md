# Background Script Documentation

## Overview

`background.js` serves as the central controller for the Safe Surf extension. It runs as a service worker in the background and manages the core functionality related to tracking protection, statistics, and communication with content scripts.

## Key Functions

### Initialization

- **Initialization**: Sets up storage, rule management, and event listeners when the extension loads
- **Rule Management**: Loads tracking and malicious site patterns from rules.json and deploys them to Chrome's filtering system

### Blocking System

- **declarativeNetRequest Integration**: Uses Chrome's declarativeNetRequest API to efficiently block trackers before they load
- **Rules Management**: Dynamically updates blocking rules for trackers and malicious sites
- **Rule Structure**: 
  - IDs 1-999: Used for tracker blocking
  - IDs 1000+: Used for malicious website protection

### Communication

- **Message Handling**: Processes requests from content scripts and popup
- **Events**: Listens for `onRuleMatchedDebug` events to track when requests are blocked
- **Cross-tab Communication**: Maintains synchronized statistics across all browser tabs

### Data Management

- **Statistics Tracking**: Records counts of trackers blocked and other security metrics
- **Storage**: Persists statistics and settings in Chrome's storage API
- **URL Checking**: Analyzes URLs for potential security threats

## Technical Details

- **API Usage**: Implements the Manifest V3 required service worker pattern
- **Error Handling**: Implements graceful degradation if problems occur
- **Performance**: Uses asynchronous operations and efficient data structures

## Integration Points

- Communicates with `content.js` to provide security analysis of web pages
- Interfaces with `popup.js` to display current statistics
- Utilizes `rules.json` for tracker and malicious site patterns 