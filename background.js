console.log('Service worker started');

// Initialize tracking stats with per-site tracking
let stats = {
  trackersBlocked: 0,
  maliciousSites: 0,
  adsBlocked: 0,
  // Track per site to avoid showing same count everywhere
  siteStats: {}
};

// Load saved stats on startup
chrome.storage.local.get(['stats'], (result) => {
  if (result.stats) {
    stats = result.stats;
    // Ensure adsBlocked exists (for users upgrading from previous version)
    if (typeof stats.adsBlocked === 'undefined') {
      stats.adsBlocked = 0;
      chrome.storage.local.set({ stats });
    }
    console.log('Loaded saved stats:', stats);
  } else {
    chrome.storage.local.set({ stats });
    console.log('Initialized new stats:', stats);
  }
});

// Get rule data from our static rules
const trackerDomains = [
  "google-analytics.com",
  "doubleclick.net",
  "facebook.com/tr",
  "adnxs.com",
  "amazon-adsystem.com",
  "criteo.com",
  "outbrain.com",
  "taboola.com",
  "hotjar.com",
  "analytics.tiktok.com",
  "googletagmanager.com",
  "googleadservices.com",
  "googlesyndication.com",
  "adservice.google.com",
  "adform.net",
  "serving-sys.com",
  "rubiconproject.com",
  "admob.com",
  "moatads.com",
  "adsafeprotected.com",
  "adsrvr.org",
  "advertising.com",
  "adroll.com",
  "2mdn.net",
  "media.net",
  "spotxchange.com",
  "spotx.tv",
  "innovid.com",
  "pagead",
  "advert",
  "banner"
];

// Monitor all web requests to track blocked items
chrome.webRequest.onErrorOccurred.addListener(
  details => {
    if (details.error === "net::ERR_BLOCKED_BY_CLIENT") {
      // This is blocked by our declarativeNetRequest rules
      const url = details.url.toLowerCase();
      
      // Check if this matches any of our tracked domains
      for (const domain of trackerDomains) {
        if (url.includes(domain)) {
          stats.trackersBlocked++;
          console.log(`Tracker blocked: ${url}, total: ${stats.trackersBlocked}`);
          
          // Save stats
          chrome.storage.local.set({ stats });
          
          // Notify content script
          if (details.tabId > 0) {
            chrome.tabs.sendMessage(details.tabId, {
              action: 'updateStats',
              stats: stats
            }).catch(() => {
              // Ignore errors if content script isn't ready
            });
          }
          
          break;
        }
      }
    }
  },
  {urls: ["<all_urls>"]}
);

// Traditional method - might not work in all cases
chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener((info) => {
  console.log('Rule matched via declarativeNetRequest:', info);
  
  if (info.rule.id < 1000) {
    stats.trackersBlocked++;
    console.log(`Tracker blocked via rule! New count: ${stats.trackersBlocked}`);
  } else {
    stats.maliciousSites++;
    console.log(`Malicious site blocked! New count: ${stats.maliciousSites}`);
  }
  
  chrome.storage.local.set({ stats });

  // Notify content script if tab exists
  if (info.tabId > 0) {
    chrome.tabs.sendMessage(info.tabId, {
      action: 'updateStats',
      stats: stats
    }).catch(() => {
      console.log('Content script not ready for stats update');
    });
  }
});

// Config for server API
const API_BASE_URL = 'http://localhost:3000/api';

// Check URL safety
async function checkUrlSafety(url) {
  try {
    // We'll check against our static rules' patterns
    const hostname = new URL(url).hostname.toLowerCase();
    const fullUrl = url.toLowerCase();
    
    // Create site-specific entry if it doesn't exist
    if (!stats.siteStats[hostname]) {
      stats.siteStats[hostname] = {
        trackersBlocked: 0,
        trackers: []
      };
    }
    
    // Check for trackers that are actually used on this site
    const foundTrackers = [];
    
    // Only report trackers specific to this site - more accurate results
    for (const domain of trackerDomains) {
      if (hostname.includes(domain) || fullUrl.includes(domain)) {
        foundTrackers.push(domain);
      }
    }
    
    // Check for malicious patterns
    const maliciousDomains = ["malware", "phishing", "scam", "virus"];
    let isMalicious = maliciousDomains.some(domain => 
      hostname.includes(domain)
    );
    
    // Check for community reports (if available)
    let communityReports = 0;
    
    // First try to get from storage cache
    const storageResult = await new Promise(resolve => {
      chrome.storage.local.get(['domainReports'], (result) => {
        resolve(result);
      });
    });
    
    const cachedReports = storageResult.domainReports || {};
    
    // If we have a recent cache (less than 1 hour old), use it
    if (cachedReports[hostname] && 
        Date.now() - cachedReports[hostname].timestamp < 3600000) {
      communityReports = cachedReports[hostname].count;
    } else {
      // Try to fetch from server without waiting too long
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 500); // 500ms timeout
        
        const response = await fetch(`${API_BASE_URL}/reports/count/${hostname}`, {
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (response.ok) {
          const data = await response.json();
          communityReports = data.count;
          
          // Update cache
          const newCache = {...cachedReports};
          newCache[hostname] = {
            count: data.count,
            timestamp: Date.now()
          };
          chrome.storage.local.set({ domainReports: newCache });
        }
      } catch (error) {
        // Network error or timeout, just continue without community data
        console.log('Error fetching community reports:', error.message);
      }
    }
    
    // Sites with high community reports are considered suspicious
    if (communityReports >= 10) {
      isMalicious = true;
    }
    
    // Update site stats with newly found trackers
    if (foundTrackers.length > 0 && !stats.siteStats[hostname].trackers.includes(foundTrackers[0])) {
      stats.siteStats[hostname].trackers = [...new Set([...stats.siteStats[hostname].trackers, ...foundTrackers])];
    }
    
    // Return site-specific tracker results
    return {
      isMalicious,
      trackers: foundTrackers,
      trackersCount: foundTrackers.length,
      stats,
      siteStats: stats.siteStats[hostname],
      communityReports
    };
  } catch (error) {
    console.error('Error checking URL safety:', error);
    return {
      isMalicious: false,
      trackers: [],
      trackersCount: 0,
      stats,
      communityReports: 0
    };
  }
}

// Update statistics and broadcast to all tabs
function updateStatistics(updates = {}, siteHostname = null) {
  console.log('Updating statistics:', updates, siteHostname ? `for site: ${siteHostname}` : '');
  
  // Apply updates to global stats
  if (updates.trackersBlocked) {
    stats.trackersBlocked += updates.trackersBlocked;
  }
  
  if (updates.maliciousSites) {
    stats.maliciousSites += updates.maliciousSites;
  }
  
  if (updates.adsBlocked) {
    stats.adsBlocked += updates.adsBlocked;
  }
  
  // Also update site-specific stats if hostname provided
  if (siteHostname && updates.trackersBlocked) {
    if (!stats.siteStats[siteHostname]) {
      stats.siteStats[siteHostname] = {
        trackersBlocked: 0,
        trackers: []
      };
    }
    
    stats.siteStats[siteHostname].trackersBlocked += updates.trackersBlocked;
    console.log(`Site-specific stats for ${siteHostname}:`, stats.siteStats[siteHostname]);
  }
  
  // Save to persistent storage
  chrome.storage.local.set({ stats });
  
  // Broadcast to all tabs
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      // Only send to active tabs
      if (tab.id > 0) {
        chrome.tabs.sendMessage(tab.id, {
          action: 'updateStats',
          stats: stats
        }).catch(error => {
          // Ignore connection errors (content script might not be ready)
        });
      }
    });
  });
  
  return stats;
}

// Handle messages including ping for connection test
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Get the hostname when available for site-specific tracking
  let hostname = '';
  if (sender && sender.tab && sender.tab.url) {
    try {
      hostname = new URL(sender.tab.url).hostname.toLowerCase();
    } catch (e) {
      console.log('Error extracting hostname:', e);
    }
  }

  if (message.action === 'ping') {
    sendResponse({status: 'ok'});
    return true;
  } else if (message.action === 'checkSafety') {
    checkUrlSafety(message.url).then(result => {
      sendResponse(result);
    }).catch(error => {
      console.error('Error checking URL:', error);
      sendResponse({
        isMalicious: false,
        trackers: [],
        trackersCount: 0,
        stats
      });
    });
    return true;
  } else if (message.action === 'resetStats') {
    stats = { 
      trackersBlocked: 0, 
      maliciousSites: 0, 
      adsBlocked: 0,
      siteStats: {} 
    };
    chrome.storage.local.set({ stats });
    sendResponse({ success: true, stats });
    return true;
  } else if (message.action === 'getStats') {
    sendResponse({ stats });
    return true;
  } else if (message.action === 'updateAdStats') {
    // Handle ad blocking stats from content script
    updateStatistics({ adsBlocked: message.adsBlocked || 0 }, hostname);
    sendResponse({ success: true, stats });
    return true;
  } else if (message.action === 'updateTrackersBlocked') {
    // Handle tracker blocking stats from content script
    console.log(`Background: Received tracker blocks update: ${message.trackersBlocked} from ${hostname}`);
    updateStatistics({ trackersBlocked: message.trackersBlocked || 0 }, hostname);
    sendResponse({ success: true, stats });
    return true;
  }
});