// List of known malicious trackers
const knownTrackers = [
    "tracker.com",
    "ads.example.com",
    "malicious-ad.net"
];

function detectTrackers() {
    let scripts = document.getElementsByTagName("script");
    let detectedTrackers = [];

    for (let script of scripts) {
        knownTrackers.forEach(tracker => {
            if (script.src.includes(tracker)) {
                detectedTrackers.push(tracker);
            }
        });
    }

    if (detectedTrackers.length > 0) {
        chrome.runtime.sendMessage({ action: "blockTracker", urls: detectedTrackers });
    }
}

// Run function on page load
window.onload = detectTrackers;
