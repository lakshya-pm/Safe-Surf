// Save options to chrome.storage
function saveOptions() {
  const apiKey = document.getElementById('api-key').value;
  const statusEl = document.getElementById('status');
  
  chrome.storage.local.set({
    'apiKey': apiKey
  }, function() {
    // Update status to let user know options were saved
    statusEl.textContent = 'Options saved.';
    statusEl.className = 'status success';
    statusEl.style.display = 'block';
    
    // Test the API key
    testApiKey(apiKey);
    
    // Hide status after 2 seconds
    setTimeout(function() {
      statusEl.style.display = 'none';
    }, 2000);
  });
}

// Test the API key with a simple request
function testApiKey(apiKey) {
  if (!apiKey) return;
  
  const statusEl = document.getElementById('status');
  const testUrl = 'https://safebrowsing.googleapis.com/v4/threatMatches:find?key=' + apiKey;
  
  const requestBody = {
    client: {
      clientId: "safe-surf-extension",
      clientVersion: "1.0.0"
    },
    threatInfo: {
      threatTypes: ["MALWARE", "SOCIAL_ENGINEERING"],
      platformTypes: ["ANY_PLATFORM"],
      threatEntryTypes: ["URL"],
      threatEntries: [
        {url: "http://example.org/"}
      ]
    }
  };
  
  fetch(testUrl, {
    method: 'POST',
    body: JSON.stringify(requestBody),
    headers: {
      'Content-Type': 'application/json'
    }
  })
  .then(response => {
    if (!response.ok) {
      throw new Error('API key may be invalid');
    }
    return response.json();
  })
  .then(data => {
    statusEl.textContent = 'API key is valid and working.';
    statusEl.className = 'status success';
    statusEl.style.display = 'block';
  })
  .catch(error => {
    statusEl.textContent = 'Error testing API key: ' + error.message;
    statusEl.className = 'status error';
    statusEl.style.display = 'block';
  });
}

// Restore options from chrome.storage
function restoreOptions() {
  chrome.storage.local.get('apiKey', function(data) {
    if (data.apiKey) {
      document.getElementById('api-key').value = data.apiKey;
    }
  });
}

// Add event listeners
document.addEventListener('DOMContentLoaded', restoreOptions);
document.getElementById('save-btn').addEventListener('click', saveOptions);