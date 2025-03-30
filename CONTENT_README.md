# Content Script Documentation

## Overview

`content.js` is injected into every webpage and provides the user interface, visual indicators, and real-time scanning capabilities for the Safe Surf extension. It communicates with the background script for security analysis and implements pattern-based ad detection directly within web pages.

## Key Components

### Initialization

- **Connection Setup**: Establishes and verifies connection with the background script
- **UI Creation**: Injects status indicators and warning banners into the page
- **Event Listeners**: Sets up message handlers and periodic scanning intervals

### SafeSurfUI Class

A comprehensive class that manages all content script functionality:

#### Security Analysis

- **Background Communication**: Requests security analysis from the background script
- **Error Handling**: Gracefully handles extension context invalidation
- **Domain Scanning**: Directly scans page elements for known tracker domains

#### Ad/Tracker Detection and Blocking

- **Pattern Detection**: Identifies ad elements based on common naming patterns
- **CSS Hiding**: Injects CSS rules to hide ad elements
- **Script Removal**: Removes ad-related script elements
- **Dynamic Monitoring**: Uses MutationObserver to catch dynamically loaded ads

#### Visual Indicators

- **Status Indicator**: Shows safety level with color-coded icon
- **Warning Banner**: Displays warning for potentially malicious sites
- **Statistics Display**: Shows count of trackers detected and blocked

## Technical Details

- **DOM Manipulation**: Uses modern DOM APIs for page modifications
- **Error Resilience**: Implements robust error handling and recovery
- **Resource Efficiency**: Optimized to minimize performance impact
- **CSS Injection**: Uses targeted CSS selectors for effective ad hiding

## Pattern-Based Ad Detection

The content script uses a sophisticated pattern-based approach to ad detection:

1. **Selector Patterns**: Identifies ad containers via ID/class naming conventions
2. **Domain Filtering**: Blocks resources from known advertising domains
3. **Dynamic Element Removal**: Continuously monitors for new ad elements
4. **Script Pattern Matching**: Identifies and disables tracking scripts

## Integration Points

- Receives security data from `background.js`
- Updates the popup with current page statistics
- Applies rules defined in `rules.json` at the DOM level 