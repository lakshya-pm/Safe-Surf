document.addEventListener('DOMContentLoaded', () => {
  // Config for server API
  const API_BASE_URL = 'http://localhost:3000/api';
  let currentUrl = '';
  let currentDomain = '';
  
  // Fetch latest stats from storage
  chrome.storage.local.get(['stats'], (result) => {
    const stats = result.stats || { trackersBlocked: 0, maliciousSites: 0 };
    updateStatsDisplay(stats);
  });

  // Get current tab URL
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]) {
      currentUrl = tabs[0].url;
      try {
        currentDomain = new URL(currentUrl).hostname;
        checkSiteStatus(currentUrl);
        fetchCommunityReports(currentDomain);
      } catch (error) {
        console.error('Error parsing URL:', error);
      }
    }
  });

  // Report button click
  document.getElementById('report-btn').addEventListener('click', () => {
    document.getElementById('report-form').style.display = 'block';
    document.getElementById('report-btn').style.display = 'none';
  });
  
  // Cancel report button
  document.getElementById('cancel-report-btn').addEventListener('click', () => {
    document.getElementById('report-form').style.display = 'none';
    document.getElementById('report-btn').style.display = 'block';
  });
  
  // Submit report form
  document.querySelector('#report-form form').addEventListener('submit', (e) => {
    e.preventDefault();
    
    const category = document.getElementById('report-category').value;
    const description = document.getElementById('report-description').value;
    
    if (!category) {
      alert('Please select a report category');
      return;
    }
    
    submitReport(currentUrl, category, description);
  });

  // Refresh button
  document.getElementById('refresh-btn').addEventListener('click', () => {
    const statusEl = document.getElementById('status');
    statusEl.textContent = 'Refreshing stats...';
    
    chrome.runtime.sendMessage({ action: 'getStats' }, (response) => {
      if (response && response.stats) {
        updateStatsDisplay(response.stats);
        statusEl.textContent = 'Stats refreshed!';
        statusEl.className = 'status safe';
        
        // Re-check the current site
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]) {
            checkSiteStatus(tabs[0].url);
            try {
              fetchCommunityReports(new URL(tabs[0].url).hostname);
            } catch (error) {
              console.error('Error parsing URL:', error);
            }
          }
        });
      } else {
        statusEl.textContent = 'Error refreshing stats';
        statusEl.className = 'status unsafe';
      }
    });
  });

  // Reset Stats button
  const resetBtn = document.getElementById('debug-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (confirm("This will reset your tracker blocking statistics. Continue?")) {
        chrome.runtime.sendMessage({ action: 'resetStats' }, (response) => {
          if (response && response.success) {
            updateStatsDisplay(response.stats);
            alert("Statistics have been reset!");
          } else {
            alert("Error resetting statistics");
          }
        });
      }
    });
  }

  // Listen for stats updates from background script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'updateStats' && message.stats) {
      updateStatsDisplay(message.stats);
      sendResponse({received: true});
    }
    return true;
  });
  
  // Fetch community reports for domain
  function fetchCommunityReports(domain) {
    if (!domain) return;
    
    const communityReportsEl = document.getElementById('community-reports');
    communityReportsEl.textContent = 'Loading reports...';
    
    // First try to get from local storage cache
    chrome.storage.local.get(['domainReports'], (result) => {
      const cachedReports = result.domainReports || {};
      
      // If we have a recent cache (less than 1 hour old), use it
      if (cachedReports[domain] && 
          Date.now() - cachedReports[domain].timestamp < 3600000) {
        displayCommunityReports(cachedReports[domain].count);
        return;
      }
      
      // Otherwise fetch from server
      fetch(`${API_BASE_URL}/reports/summary/${domain}`)
        .then(response => response.json())
        .then(data => {
          // Update cache
          const newCache = {...cachedReports};
          newCache[domain] = {
            count: data.summary.reduce((acc, item) => acc + item.count, 0),
            timestamp: Date.now()
          };
          chrome.storage.local.set({ domainReports: newCache });
          
          // Display the report count
          displayCommunityReports(data.summary.reduce((acc, item) => acc + item.count, 0));
        })
        .catch(error => {
          console.error('Error fetching reports:', error);
          communityReportsEl.textContent = 'Could not load reports';
        });
    });
  }
  
  // Display community reports count
  function displayCommunityReports(count) {
    const communityReportsEl = document.getElementById('community-reports');
    
    if (count === 0) {
      communityReportsEl.textContent = 'No community reports for this site';
      communityReportsEl.style.color = '#3c763d';
    } else {
      communityReportsEl.textContent = `${count} community ${count === 1 ? 'report' : 'reports'} for this site`;
      
      // Color-code based on severity
      if (count >= 10) {
        communityReportsEl.style.color = '#a94442'; // Red for high reports
      } else if (count >= 3) {
        communityReportsEl.style.color = '#8a6d3b'; // Yellow for medium reports
      } else {
        communityReportsEl.style.color = '#31708f'; // Blue for low reports
      }
    }
  }
  
  // Submit report to server
  function submitReport(url, category, description) {
    if (!url) {
      alert('Error: Cannot determine the current website');
      return;
    }
    
    // Get a unique ID for this extension installation
    chrome.storage.local.get(['extensionId'], (result) => {
      let extensionId = result.extensionId;
      
      // If no ID exists, create one
      if (!extensionId) {
        extensionId = 'ss_' + Math.random().toString(36).substring(2, 15);
        chrome.storage.local.set({ extensionId });
      }
      
      // Prepare the report data
      const reportData = {
        url,
        category,
        description,
        reporterExtensionId: extensionId
      };
      
      // Submit to server
      fetch(`${API_BASE_URL}/reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(reportData)
      })
      .then(response => {
        if (!response.ok) {
          throw new Error('Failed to submit report');
        }
        return response.json();
      })
      .then(data => {
        // Show success message
        document.getElementById('report-form').style.display = 'none';
        document.getElementById('success-message').style.display = 'block';
        
        // Update local cache to include this new report
        try {
          const domain = new URL(url).hostname;
          chrome.storage.local.get(['domainReports'], (result) => {
            const cachedReports = result.domainReports || {};
            
            if (cachedReports[domain]) {
              cachedReports[domain].count++;
            } else {
              cachedReports[domain] = {
                count: 1,
                timestamp: Date.now()
              };
            }
            
            chrome.storage.local.set({ domainReports: cachedReports });
            displayCommunityReports(cachedReports[domain].count);
          });
        } catch (error) {
          console.error('Error updating report cache:', error);
        }
        
        // Hide success message after 3 seconds
        setTimeout(() => {
          document.getElementById('success-message').style.display = 'none';
          document.getElementById('report-btn').style.display = 'block';
        }, 3000);
      })
      .catch(error => {
        console.error('Error:', error);
        alert('Failed to submit report. Please try again later.');
        document.getElementById('report-form').style.display = 'none';
        document.getElementById('report-btn').style.display = 'block';
      });
    });
  }
});

function updateStatsDisplay(stats) {
  const adsBlockedEl = document.getElementById('ads-blocked');
  const trackersBlockedEl = document.getElementById('trackers-blocked');
  const maliciousBlockedEl = document.getElementById('malicious-blocked');
  
  if (adsBlockedEl) adsBlockedEl.textContent = stats.adsBlocked || 0;
  if (trackersBlockedEl) trackersBlockedEl.textContent = stats.trackersBlocked;
  if (maliciousBlockedEl) maliciousBlockedEl.textContent = stats.maliciousSites;
}

function checkSiteStatus(url) {
  const statusEl = document.getElementById('status');
  chrome.runtime.sendMessage({ action: 'checkSafety', url: url }, (response) => {
    if (chrome.runtime.lastError) {
      statusEl.textContent = 'Error checking site safety';
      statusEl.className = 'status unsafe';
      return;
    }

    // Update stats display
    if (response && response.stats) {
      updateStatsDisplay(response.stats);
    }

    if (response && response.isMalicious) {
      statusEl.textContent = 'Warning: This site may be unsafe!';
      statusEl.className = 'status unsafe';
    } else if (response && response.trackersCount > 0) {
      statusEl.textContent = `${response.trackersCount} trackers detected`;
      if (response.stats && response.stats.trackersBlocked > 0) {
        statusEl.textContent += ` (${response.stats.trackersBlocked} blocked)`;
      }
      statusEl.className = 'status warning';
    } else {
      statusEl.textContent = 'This site appears to be safe';
      statusEl.className = 'status safe';
    }

    // Display tracker list if any are found
    const trackerListEl = document.getElementById('tracker-list');
    if (trackerListEl && response && response.trackers && response.trackers.length > 0) {
      trackerListEl.innerHTML = '<h3>Detected Trackers:</h3><ul>' +
        response.trackers.map(tracker => `<li>${tracker}</li>`).join('') +
        '</ul>';
    } else if (trackerListEl) {
      trackerListEl.innerHTML = '';
    }
  });
}