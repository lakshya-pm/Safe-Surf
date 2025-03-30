# Popup Interface Documentation

## Overview

The popup interface consists of `popup.html` and `popup.js`, which together provide the user interface that appears when users click the extension icon. This interface displays statistics, current security status, and user controls.

## Components

### HTML Structure (`popup.html`)

- **Header Section**: Displays the extension name and logo
- **Statistics Panel**: Shows trackers blocked, ads blocked, and malicious sites blocked
- **Status Indicator**: Visual representation of the current site's security status
- **Control Buttons**: Provides user options like refreshing protection

### JavaScript Functionality (`popup.js`)

- **Initialization**: Sets up the popup UI when opened
- **Data Retrieval**: Fetches current statistics from the background script
- **Event Listeners**: Handles user interactions with buttons and controls
- **UI Updates**: Dynamically updates the display based on current security status

## Key Features

### Statistics Display

- **Real-time Counter**: Shows how many trackers have been blocked
- **Current Page Analysis**: Displays security status for the active tab
- **Historical Data**: Shows cumulative statistics since installation

### User Controls

- **Refresh Protection**: Button to re-analyze the current page
- **Status Indicator**: Color-coded visual showing the safety level
- **Detailed Information**: Expandable sections with additional details

## Technical Details

- **Background Communication**: Uses Chrome messaging to request data from background script
- **Active Tab Integration**: Fetches information specific to the currently active tab
- **Event Handling**: Properly manages button clicks and user interactions
- **Responsive Design**: Adapts to different screen sizes and resolutions

## CSS Styling

The popup interface uses `styles.css` for:

- **Consistent Branding**: Matches the extension's visual identity
- **Status Colors**: Green (safe), Yellow (caution), Red (danger)
- **Clean Layout**: Organized presentation of information
- **Interactive Elements**: Styled buttons and hover effects

## Integration Points

- Receives statistics and security status from `background.js`
- Displays information gathered by `content.js` from the active tab
- Provides controls that affect both background and content scripts 