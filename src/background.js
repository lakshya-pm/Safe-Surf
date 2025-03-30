let trackerList = [];
let maliciousIPs = [];

// Fetch tracker data from DuckDuckGo Tracker Radar
async function fetchTrackerData() {
  try {
    const response = await fetch('https://staticcdn.duckduckgo.com/trackerblocking/v3/tds.json');
    const data = await response.json();
    trackerList = Object.keys(data.trackers);
  } catch (error) {
    console.error('Error fetching tracker data:', error);
  }
}

// Fetch malicious IP data from AbuseIPDB
async function fetchMaliciousIPs() {
  try {
    const response = await fetch('https://api.abuseipdb.com/api/v2/blacklist', {
      headers: {
        'Key': 'YOUR_ABUSEIPDB_API_KEY',
        'Accept': 'application/json'
      }
    });
    const data = await response.json();
    maliciousIPs = data.data.map(entry => entry.ipAddress);
  } catch (error) {
    console.error('Error fetching malicious IP data:', error);
  }
}

// Initialize data
fetchTrackerData();
fetchMaliciousIPs();

// Listen to web requests
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    const url = new URL(details.url);
    if (trackerList.includes(url.hostname) || maliciousIPs.includes(url.hostname)) {
      console.warn(`Blocking request to: ${url.hostname}`);
      return { cancel: true };
    }
  },
  { urls: ["<all_urls>"] },
  ["blocking"]
);
