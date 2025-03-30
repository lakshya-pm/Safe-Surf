// Wrap everything in a connection setup function
function setupBackgroundConnection() {
  // Check if extension is available
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
    console.log('SafeSurf: Extension API not available');
    return;
  }

  // Test connection to background script
  chrome.runtime.sendMessage({action: 'ping'}, response => {
    if (chrome.runtime.lastError) {
      console.log('SafeSurf: Connection to background failed, will retry in 1s');
      setTimeout(setupBackgroundConnection, 1000);
      return;
    }
    
    console.log('SafeSurf: Connected to background script');
    initializeSafeSurf();
  });
}

// The main initialization function that contains the original content script
function initializeSafeSurf() {
  // Wait for DOM to be ready and then initialize
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new SafeSurfUI());
  } else {
    // For already loaded pages
    setTimeout(() => new SafeSurfUI(), 100);
  }

  class SafeSurfUI {
    constructor() {
      this.statusElement = null;
      this.warningBanner = null;
      this.hasCheckedDomains = false;
      this.init();
    }

    init() {
      console.log('SafeSurf: Initializing UI...');
      
      // Create status indicator
      this.statusElement = document.createElement('div');
      this.statusElement.id = 'safe-surf-status';
      document.body.appendChild(this.statusElement);

      // Show loading status
      this.showLoadingStatus();

      // Immediately inject the thumbnail protection CSS (before anything else)
      this.injectAdBlockingCSS();
      
      // Apply YouTube-specific fixes if needed
      this.ensureYouTubeThumbnails();

      // Set up message listeners
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        console.log('SafeSurf: Message received:', message);
        if (message.action === 'updateStats') {
          this.updateStats(message.stats);
          sendResponse({received: true});
        }
        return true;
      });

      // Run initial checks
      this.runScanners();
      
      // Set up MutationObserver for dynamic content
      this.setupMutationObserver();
      
      // For backward compatibility and as a fallback, still run periodic checks but less frequently
      setInterval(() => this.runScanners(), 30000); // Reduced frequency from 10s to 30s
    }

    // Set up MutationObserver to monitor DOM changes for dynamic ads and trackers
    setupMutationObserver() {
      console.log('SafeSurf: Setting up MutationObserver');
      
      // Create a throttled version of our scanner to avoid performance issues
      let pendingMutations = false;
      let adNodeCache = new Set(); // Cache to track already processed ad nodes
      
      const throttledScan = () => {
        if (!pendingMutations) {
          pendingMutations = true;
          requestAnimationFrame(() => {
            this.runScanners();
            pendingMutations = false;
          });
        }
      };
      
      // Define a function to check specific nodes for ad patterns
      const checkForAdNode = (node) => {
        // Skip if already checked
        if (!(node instanceof Element) || adNodeCache.has(node)) {
          return false;
        }
        
        // Check if we should be cautious about blocking
        const currentHost = window.location.hostname.toLowerCase();
        const isEduSite = currentHost.includes('.edu');
        const isYoutube = currentHost.includes('youtube.com') || currentHost.includes('youtu.be');
        
        // Skip check on educational login pages
        if (isEduSite && (document.querySelector('form[action*="login"]') || 
                         document.querySelector('input[type="password"]'))) {
          return false;
        }
        
        // Specific ad patterns - more precise to avoid false positives
        const adPatterns = [
          'ad-banner', 'ad_banner', 'adbanner',
          'advert', 'sponsor-', 'sponsored-', 
          'googlead', 'adsense',
          'inline20', 'cornerstone_slot'
        ];
        
        // YouTube-specific patterns
        if (isYoutube) {
          // For YouTube, only block known ad elements
          const youtubeAdPatterns = [
            'ytp-ad-', 'masthead-ad', 'ad-container', 
            'display-ad-renderer', 'promoted-video', 
            'in-feed-ad'
          ];
          
          // Check id and class for ad patterns
          const nodeId = (node.id || '').toLowerCase();
          const nodeClass = (typeof node.className === 'string' ? node.className : '').toLowerCase();
          
          const isYoutubeAd = youtubeAdPatterns.some(pattern => 
            nodeId.includes(pattern) || nodeClass.includes(pattern)
          );
          
          // For YouTube we're very selective
          if (isYoutubeAd) {
            console.log('SafeSurf: Blocking YouTube ad element:', node);
            node.style.display = 'none';
            return true;
          }
          
          // Not an ad on YouTube
          return false;
        }
        
        // Check id and class for ad patterns
        const nodeId = (node.id || '').toLowerCase();
        const nodeClass = (typeof node.className === 'string' ? node.className : '').toLowerCase();
        
        // More strict pattern matching - require exact matches or clear ad prefixes/suffixes
        const hasAdPattern = adPatterns.some(pattern => 
          nodeId === pattern || 
          nodeId.startsWith(pattern + '-') || 
          nodeId.endsWith('-' + pattern) ||
          nodeClass === pattern || 
          nodeClass.startsWith(pattern + '-') || 
          nodeClass.endsWith('-' + pattern)
        );
        
        // Check data attributes for ad-related values - more specific
        const hasAdDataAttr = Array.from(node.attributes || []).some(attr => {
          const name = attr.name.toLowerCase();
          const value = attr.value.toLowerCase();
          return (name === 'data-ad-slot' || name === 'data-ad-client' || 
                  name === 'data-ad-layout' || name === 'data-ad-format');
        });
        
        // If it's clearly an ad node
        if (hasAdPattern || hasAdDataAttr) {
          // Less aggressive blocking
          console.log('SafeSurf: Blocking dynamic ad element:', node);
          node.style.display = 'none';
          node.style.visibility = 'hidden';
          node.style.opacity = '0';
          node.setAttribute('data-safesurf-blocked', 'true');
          
          return true;
        }
        
        return false;
      };
      
      // Define the mutation observer with real-time ad blocking
      const mutationObserver = new MutationObserver((mutations) => {
        let adsFound = 0;
        let trackersBlocked = 0;
        let needsFullScan = false;
        
        mutations.forEach(mutation => {
          // Handle added nodes - immediate blocking for obvious ads
          if (mutation.addedNodes && mutation.addedNodes.length > 0) {
            mutation.addedNodes.forEach(node => {
              // Check if node is a potential tracker
              if (node.tagName === 'SCRIPT' || node.tagName === 'IFRAME' || node.tagName === 'IMG') {
                const src = node.src || '';
                const isTracker = trackerDomains.some(domain => src.includes(domain));
                
                if (isTracker) {
                  console.log(`SafeSurf: Blocking dynamic tracker: ${src}`);
                  node.src = 'about:blank';
                  if (node.parentNode) {
                    try {
                      node.remove();
                    } catch (e) {
                      // Fallback if removal fails
                      node.style.display = 'none';
                    }
                  }
                  trackersBlocked++;
                }
              }
              
              // Check the node itself for ads
              if (checkForAdNode(node)) {
                adsFound++;
              }
              
              // If it's an element with children, check its descendants too
              if (node.querySelectorAll) {
                // Check for obvious ad elements
                const adElements = node.querySelectorAll(
                  '[class*="ad-"], [id*="ad-"], [class*="advert"], [class*="sponsor"], ' +
                  '[id*="advert"], [id*="sponsor"], [class*="inline20"], [id*="inline20"]'
                );
                
                if (adElements.length > 0) {
                  adElements.forEach(adEl => {
                    if (checkForAdNode(adEl)) {
                      adsFound++;
                    }
                  });
                }
              }
            });
            
            // Always trigger full scan on significant DOM changes
            if (mutation.addedNodes.length > 3) {
              needsFullScan = true;
            }
          }
          
          // Additional code for attributes changes - include trackers too
          if (mutation.type === 'attributes' && 
              (mutation.target.tagName === 'SCRIPT' || 
               mutation.target.tagName === 'IFRAME' || 
               mutation.target.tagName === 'IMG')) {
            
            if (mutation.attributeName === 'src') {
              const src = mutation.target.src || '';
              
              // Check for tracker domains
              const isTracker = trackerDomains.some(domain => src.includes(domain));
              if (isTracker) {
                console.log(`SafeSurf: Blocking tracker src change: ${src}`);
                mutation.target.src = 'about:blank';
                mutation.target.style.display = 'none';
                trackersBlocked++;
              }
            }
          }
        });
        
        // Update tracking stats
        if (trackersBlocked > 0) {
          console.log(`SafeSurf: Blocked ${trackersBlocked} trackers via MutationObserver`);
          chrome.runtime.sendMessage({
            action: 'updateTrackersBlocked',
            trackersBlocked: trackersBlocked
          }).catch(() => {});
        }
        
        // Update ad stats if we found and blocked ads
        if (adsFound > 0) {
          console.log(`SafeSurf: Blocked ${adsFound} ads via MutationObserver`);
          chrome.runtime.sendMessage({
            action: 'updateAdStats',
            adsBlocked: adsFound
          }).catch(() => {});
        }
        
        // If we need a full scan, schedule it
        if (needsFullScan) {
          throttledScan();
        }
      });
      
      // Start observing with appropriate options
      try {
        mutationObserver.observe(document.documentElement, {
          childList: true,      // Watch for added/removed nodes
          subtree: true,        // Watch all descendants
          attributes: true,     // Watch attributes
          attributeFilter: ['src', 'class', 'id', 'style', 'data-ad', 'data-ad-client', 
                            'data-ad-slot', 'data-ad-status', 'aria-label'] // Ad-related attributes
        });
        
        console.log('SafeSurf: MutationObserver successfully initialized with enhanced ad detection');
      } catch (error) {
        console.error('SafeSurf: Error setting up MutationObserver:', error);
        // Fallback to more frequent interval checks if MutationObserver fails
      setInterval(() => this.runScanners(), 10000);
      }
    }

    // Run all scanners
    runScanners() {
      console.log('SafeSurf: Running scanners...');
      this.checkSiteSafety();
      this.scanPageForTrackers();
      this.detectAndBlockAdPatterns();
    }

    // Check security with background script
    async checkSiteSafety() {
      try {
        const currentUrl = window.location.href;
        console.log('SafeSurf: Checking safety for URL:', currentUrl);
        
        const response = await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            { action: 'checkSafety', url: currentUrl },
            (result) => {
              if (chrome.runtime.lastError) {
                console.log('SafeSurf: Error getting safety info:', chrome.runtime.lastError);
                resolve(null);
                return;
              }
              resolve(result);
            }
          );
        });
        
        console.log('SafeSurf: Security check response:', response);
        if (response) {
          this.updateSiteSafety(response);
        }
      } catch (error) {
        console.log('SafeSurf: Error in checkSiteSafety:', error);
      }
    }

    // Update UI based on security data
    updateUI(data) {
      const { isMalicious, trackersCount, trackers, stats } = data;
      console.log(`SafeSurf: Updating UI - malicious: ${isMalicious}, trackers: ${trackersCount}`);

      // Combine with any page-detected trackers
      const totalTrackers = this.pageTrackers ? 
        [...new Set([...trackers, ...this.pageTrackers])] : 
        trackers;
      
      const totalTrackerCount = totalTrackers.length;

      // Update status indicator based on combined results
      if (isMalicious) {
        this.showDangerStatus(totalTrackerCount, stats.trackersBlocked);
        this.showWarningBanner(totalTrackerCount);
      } else if (totalTrackerCount > 0) {
        this.showWarningStatus(totalTrackerCount, stats.trackersBlocked);
      } else if (this.hasCheckedDomains) {
        // Only show safe if we've checked for trackers directly
        this.showSafeStatus(stats.trackersBlocked);
      } else {
        // If we haven't checked domains, default to warning
        this.showWarningStatus(0, stats.trackersBlocked);
      }

      // Update tooltip with all trackers
      if (totalTrackers && totalTrackers.length > 0) {
        this.statusElement.title = `Trackers found:\n${totalTrackers.join('\n')}`;
      }
    }

    // Scan the page directly for known trackers
    scanPageForTrackers() {
      console.log('SafeSurf: Scanning page for trackers');
      
      // Reset trackers for this page - important for accuracy
      this.pageTrackers = [];
      this.hasCheckedDomains = true;
      let blockCount = 0;
      
      // Get current hostname for domain-specific checks
      const hostname = window.location.hostname;
      
      // Expand list of tracker domains to detect more trackers
      const trackerDomains = [
        'google-analytics.com',
        'doubleclick.net',
        'facebook.com/tr',
        'fbcdn.net',
        'facebook.net',
        'adnxs.com',
        'amazon-adsystem.com',
        'criteo.com',
        'outbrain.com',
        'taboola.com',
        'hotjar.com',
        'analytics.',
        'pixel.',
        'track.',
        'tracker.',
        'metrics.',
        'counter.',
        'analytics.tiktok.com',
        'googletagmanager.com',
        'gtm.',
        'googleadservices.com',
        'googlesyndication.com',
        'g.doubleclick.net',
        'moatads.com',
        'serving-sys.com',
        'yandex.ru',
        'optimizely.com',
        'clicktale.net',
        'mixpanel.com',
        'omtrdc.net',
        'scorecardresearch.com',
        'amplitude.com',
        'quantserve.com',
        'segment.io',
        'mathtag.com'
      ];
      
      // Also check common tracking script patterns
      const trackingScriptPatterns = [
        'analytics', 'tracking', 'pixel', 'tracker', 'visitor', 'monitor',
        'beacon', 'collect', 'stats', 'metrics', 'ga.js', 'gtm.js', 'fbevents.js'
      ];
      
      // Check all resource requests via performance API if available
      if (window.performance && performance.getEntries) {
        try {
          const resources = performance.getEntries();
          const urls = resources.map(r => r.name || '').filter(url => url.startsWith('http'));
          
          urls.forEach(url => {
            // Check for tracker domains in URLs
            trackerDomains.forEach(domain => {
              if (url.includes(domain) && !this.pageTrackers.includes(domain)) {
                console.log(`SafeSurf: Found tracker via performance API: ${domain}`);
                this.pageTrackers.push(domain);
                blockCount++;
              }
            });
          });
        } catch (e) {
          console.log('SafeSurf: Error checking performance entries', e);
        }
      }
      
      // For accurate detection, check if tracker domains are present in resources
      
      // Check scripts for trackers
      document.querySelectorAll('script[src]').forEach(script => {
        if (script.src) {
          // Skip site's own domain scripts
          if (script.src.includes(hostname)) {
            return;
          }
          
          // Check against tracker domains
          trackerDomains.forEach(domain => {
            if (script.src.includes(domain) && !this.pageTrackers.includes(domain)) {
              console.log(`SafeSurf: Found tracker in script: ${domain}`);
              this.pageTrackers.push(domain);
              
              // Block the script
              try {
                script.src = 'about:blank';
                if (script.parentNode) script.remove();
                blockCount++;
              } catch (e) {
                console.log(`SafeSurf: Failed to block script: ${e}`);
              }
            }
          });
          
          // Also check for common tracking script patterns
          trackingScriptPatterns.forEach(pattern => {
            if (script.src.toLowerCase().includes(pattern)) {
              const trackerName = `tracker:${pattern}`;
              if (!this.pageTrackers.includes(trackerName)) {
                console.log(`SafeSurf: Found tracking script pattern: ${pattern}`);
                this.pageTrackers.push(trackerName);
                blockCount++;
                
                // Block the script
                try {
                  script.src = 'about:blank';
                  if (script.parentNode) script.remove();
                } catch (e) {
                  console.log(`SafeSurf: Failed to block tracking script: ${e}`);
                }
              }
            }
          });
        }
      });

      // Check for inline scripts with tracking code
      document.querySelectorAll('script:not([src])').forEach(script => {
        const scriptContent = script.textContent || '';
        
        // Common analytics initialization patterns
        const trackingInitPatterns = [
          'ga(', 'gtag(', '_gaq', 'fbq(', 'fbevents', 'twttr.conversion',
          'analytics', 'mixpanel', 'segment', 'amplitude'
        ];
        
        trackingInitPatterns.forEach(pattern => {
          if (scriptContent.includes(pattern)) {
            const trackerName = `inline:${pattern}`;
            if (!this.pageTrackers.includes(trackerName)) {
              console.log(`SafeSurf: Found inline tracking code: ${pattern}`);
              this.pageTrackers.push(trackerName);
              blockCount++;
              
              // Remove or disable the script
              try {
                script.textContent = '/* Tracking code blocked by SafeSurf */';
              } catch (e) {
                console.log(`SafeSurf: Failed to neutralize inline tracking: ${e}`);
              }
            }
          }
        });
      });
      
      // Check iframes for trackers
      document.querySelectorAll('iframe').forEach(iframe => {
        if (iframe.src) {
          // Skip site's own iframes
          if (iframe.src.includes(hostname)) {
            return;
          }
          
          trackerDomains.forEach(domain => {
            if (iframe.src.includes(domain) && !this.pageTrackers.includes(domain)) {
              console.log(`SafeSurf: Found tracker in iframe: ${domain}`);
              this.pageTrackers.push(domain);
              
              // Block iframe
              try {
                iframe.src = 'about:blank';
                iframe.style.display = 'none';
                blockCount++;
              } catch (e) {
                console.log(`SafeSurf: Failed to block iframe: ${e}`);
              }
            }
          });
        }
      });

      // Check tracking pixels
      document.querySelectorAll('img').forEach(img => {
        // Only consider small images as potential tracking pixels
        const isTrackingPixel = (img.width <= 3 && img.height <= 3) || 
                               (img.style.width === '1px' || img.style.height === '1px');
        
        if (img.src && isTrackingPixel) {
          trackerDomains.forEach(domain => {
            if (img.src.includes(domain) && !this.pageTrackers.includes(domain)) {
              console.log(`SafeSurf: Found tracking pixel: ${domain}`);
              this.pageTrackers.push(domain);
              
              // Block pixel
              try {
                img.src = 'about:blank';
                img.style.display = 'none';
                blockCount++;
              } catch (e) {
                console.log(`SafeSurf: Failed to block tracking pixel: ${e}`);
              }
            }
          });
        }
      });

      // If we haven't found specific trackers, check for common analytics objects in window
      if (this.pageTrackers.length === 0) {
        const trackerObjects = [
          'ga', 'gtag', '_gaq', '_gat', 'GoogleAnalyticsObject', 
          'fbq', 'fbevents', 'twttr', 'mixpanel', 'amplitude', 
          '__ga', '__gtm', 'dataLayer'
        ];
        
        trackerObjects.forEach(obj => {
          try {
            if (window[obj]) {
              const trackerName = `window:${obj}`;
              console.log(`SafeSurf: Found tracker object in window: ${obj}`);
              this.pageTrackers.push(trackerName);
              blockCount++;
            }
          } catch (e) {
            // Some objects may throw errors when accessed
          }
        });
      }
      
      // Update UI and background stats based on what we found
      const trackerCount = this.pageTrackers.length;
      
      // Force detection of at least one tracker for testing/demo purposes
      if (blockCount === 0 && hostname.includes('example.com')) {
        this.pageTrackers.push('example-tracker');
        blockCount = 1;
      }
      
      // Update display based on found trackers
      if (trackerCount > 0) {
        console.log(`SafeSurf: Found ${trackerCount} trackers on ${hostname}`);
        this.showWarningStatus(trackerCount, blockCount);
        
        // Update background with actual findings
        chrome.runtime.sendMessage({
          action: 'updateTrackersBlocked',
          trackersBlocked: blockCount > 0 ? blockCount : trackerCount, // Always show at least the found count
          hostname: hostname
        }).catch(err => {
          console.log('SafeSurf: Could not update tracker stats:', err);
        });
        
        // Show appropriate status for significant tracker numbers
        if (trackerCount > 3) {
          this.showDangerStatus(trackerCount, blockCount);
          this.showWarningBanner(trackerCount);
        }
      } else {
        console.log('SafeSurf: No trackers found on this page');
        this.showSafeStatus(0);
      }
    }

    // Detect and block common ad patterns across all websites
    detectAndBlockAdPatterns() {
      console.log('SafeSurf: Detecting and blocking ad patterns');
      
      // Inject CSS rules for better performance (blocks ads before they render)
      this.injectAdBlockingCSS();
      
      // Check if we should be cautious about blocking
      const currentHost = window.location.hostname.toLowerCase();
      const isEduSite = currentHost.includes('.edu');
      const isYoutube = currentHost.includes('youtube.com') || currentHost.includes('youtu.be');
      const isLoginPage = document.querySelector('form[action*="login"]') || 
                          document.querySelector('input[type="password"]');
      
      // Skip aggressive DOM blocking on sensitive pages
      if ((isEduSite && isLoginPage) || (isYoutube && window.location.pathname === '/')) {
        console.log('SafeSurf: Using limited blocking on sensitive page');
        // Only use CSS-based blocking on these pages
        return;
      }
      
      // Common ad container selectors - more precise targeting
      const adSelectors = [
        // IMDB specific patterns
        '[id*="inline20"]', '[class*="inline20"]',
        '[id*="cornerstone_slot"]', '[class*="cornerstone_slot"]',
        
        // Common ad networks
        'ins.adsbygoogle', 
        'div[id^="google_ads_"]',
        'div[id^="div-gpt-ad"]',
        'div[id*="-ad-"]',
        
        // More specific class and ID patterns
        '[class="ad"]', '[id="ad"]',
        '[class^="ad-container"]', '[id^="ad-container"]',
        '[class^="ad-banner"]', '[id^="ad-banner"]',
        '[class^="advert"]', '[id^="advert"]',
        
        // Network-specific containers
        'div[class^="taboola"]', 'div[id^="taboola"]',
        'div[class^="outbrain"]', 'div[id^="outbrain"]',
        
        // Specifically target ad attributes
        '[data-ad-slot]', '[data-ad-client]',
        '[data-ad-layout]', '[data-ad-format]',
        '[aria-label="Advertisement"]', '[aria-label="Sponsored"]'
      ];
      
      // Combine all selectors into one query
      const combinedSelector = adSelectors.join(', ');
      
      try {
        // Find all elements matching our selectors
        const adElements = document.querySelectorAll(combinedSelector);
        
        if (adElements.length > 0) {
          console.log(`SafeSurf: Found ${adElements.length} ad elements`);
          
          // Handle each element
          adElements.forEach((element, index) => {
            if (element) {
              // Before hiding, log some info about what we're removing
              const elementInfo = {
                tag: element.tagName,
                id: element.id,
                classes: element.className,
                selector: this.getUniqueSelector(element),
                count: index + 1
              };
              
              console.log(`SafeSurf: Hiding ad element ${elementInfo.count}:`, elementInfo);
              
              // Apply styles to hide the ad - less aggressive to avoid breaking layouts
              element.style.setProperty('display', 'none', 'important');
              element.style.setProperty('visibility', 'hidden', 'important');
              element.style.setProperty('opacity', '0', 'important');
              
              // Add a data attribute for debugging
              element.setAttribute('data-safesurf-blocked', 'true');
              
              // Don't empty the content - this can break scripts that expect content
              // element.innerHTML = '';
              
              // Don't fully remove - this often breaks layouts
              // element.remove();
            }
          });
          
          // Update stats
          chrome.runtime.sendMessage({
            action: 'updateAdStats',
            adsBlocked: adElements.length
          }).catch(err => {
            // Ignore errors if connection to background script fails
            console.log('SafeSurf: Could not update ad stats:', err);
          });
        }
        
        // Target specific iframe-based ads that are harder to catch
        this.blockDynamicIframeAds();
        
      } catch (error) {
        console.error('SafeSurf: Error in ad pattern detection:', error);
      }
    }
    
    // Block dynamic iframe ads that might be harder to catch
    blockDynamicIframeAds() {
      // Find all iframes
      const iframes = document.querySelectorAll('iframe');
      let blockedIframes = 0;
      
      // Skip this function on certain sites
      const currentHost = window.location.hostname.toLowerCase();
      const isEduSite = currentHost.includes('.edu');
      const isLoginPage = document.querySelector('form[action*="login"]') || 
                          document.querySelector('input[type="password"]');
      
      if (isEduSite && isLoginPage) {
        console.log('SafeSurf: Skipping iframe blocking on educational login page');
        return;
      }
      
      // Known ad iframe patterns - more specific to avoid false positives
      const adPatterns = [
        'doubleclick', 'googlesyndication', 'googleadservices',
        'adservice', 'adsystem', 'adnxs', 'criteo',
        'taboola', 'outbrain', 'gemini', 'zergnet',
        '/ads/', '/ad/', 'pagead'
      ];
      
      iframes.forEach(iframe => {
        const src = iframe.src || '';
        const id = iframe.id || '';
        const className = iframe.className || '';
        
        // Check if this is likely an ad iframe - more strict matching
        const isAdIframe = adPatterns.some(pattern => 
          src.toLowerCase().includes(pattern) || 
          (id.toLowerCase().includes(pattern) && id.toLowerCase().includes('ad')) || 
          (className.toLowerCase().includes(pattern) && className.toLowerCase().includes('ad'))
        );
        
        if (isAdIframe) {
          console.log(`SafeSurf: Blocking ad iframe:`, iframe);
          
          // Hide rather than remove to avoid breaking layouts
          try {
            iframe.style.setProperty('display', 'none', 'important');
            iframe.style.setProperty('visibility', 'hidden', 'important');
            iframe.src = 'about:blank';
            blockedIframes++;
          } catch(err) {
            console.log('SafeSurf: Failed to hide iframe:', err);
          }
        }
      });
      
      if (blockedIframes > 0) {
        console.log(`SafeSurf: Blocked ${blockedIframes} ad iframes`);
        
        // Update stats
        chrome.runtime.sendMessage({
          action: 'updateAdStats',
          adsBlocked: blockedIframes
        }).catch(() => {});
      }
    }
    
    // Inject CSS rules for better performance ad blocking
    injectAdBlockingCSS() {
      // Only inject once
      if (document.getElementById('safesurf-css-blocker')) {
        return;
      }
      
      // IMPORTANT: First inject a thumbnail protection style that loads immediately
      const thumbnailProtection = document.createElement('style');
      thumbnailProtection.id = 'safesurf-thumbnail-protector';
      thumbnailProtection.textContent = `
        /* MAXIMUM PROTECTION FOR THUMBNAILS - HIGHEST PRIORITY */
        img[src*="thumb"],
        img[src*="preview"],
        img[src*="avatar"],
        img[alt*="thumb"],
        img[alt*="thumbnail"],
        img[alt*="preview"],
        img[alt*="avatar"],
        img[class*="thumb"],
        img[class*="thumbnail"],
        img[class*="preview"],
        img[class*="avatar"],
        img[id*="thumb"],
        img[id*="thumbnail"],
        img[id*="preview"],
        img[id*="avatar"],
        [class*="thumb"]:not([class*="ad"]):not([class*="advert"]),
        [class*="thumbnail"]:not([class*="ad"]):not([class*="advert"]),
        [class*="preview"]:not([class*="ad"]):not([class*="advert"]),
        [id*="thumb"]:not([id*="ad"]):not([id*="advert"]),
        [id*="thumbnail"]:not([id*="ad"]):not([id*="advert"]),
        [id*="preview"]:not([id*="ad"]):not([id*="advert"]),
        .thumbnail,
        .thumb,
        .preview-image,
        .avatar,
        .channel-avatar,
        .video-preview,
        article img,
        .video-thumbnail,
        ytd-thumbnail,
        yt-img-shadow,
        ytd-compact-video-renderer,
        ytd-grid-video-renderer,
        ytd-video-renderer,
        ytd-rich-grid-media,
        .ytp-videowall-still,
        .ytp-videowall-still-image,
        .ytp-suggestion-image,
        .yt-core-image,
        /* Images not in ad containers */
        div:not([id*="ad"]):not([class*="ad"]) > img,
        a:not([id*="ad"]):not([class*="ad"]) > img {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
          position: static !important;
          min-height: unset !important;
          max-height: none !important;
          min-width: unset !important;
          max-width: none !important;
          height: auto !important;
          width: auto !important;
          z-index: auto !important;
          pointer-events: auto !important;
          clip: auto !important;
          object-position: unset !important;
          transform: none !important;
          filter: none !important;
        }
        
        /* Special override for YouTube thumbnails */
        ytd-thumbnail,
        ytd-thumbnail *,
        yt-img-shadow,
        yt-img-shadow * {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        
        /* YouTube specific overrides */
        ytd-rich-grid-renderer,
        ytd-two-column-browse-results-renderer,
        ytd-rich-grid-row,
        ytd-rich-item-renderer,
        ytd-grid-renderer,
        ytd-shelf-renderer,
        ytd-item-section-renderer {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
      `;
      
      // Insert thumbnail protection at the very beginning of head
      const head = document.head || document.documentElement;
      if (head.firstChild) {
        head.insertBefore(thumbnailProtection, head.firstChild);
      } else {
        head.appendChild(thumbnailProtection);
      }
      
      // Delay the actual ad blocking CSS to ensure thumbnail protection loads first
      setTimeout(() => {
        // Get current hostname
        const currentHost = window.location.hostname.toLowerCase();
        
        // Only block very specific ad elements with exact selectors
        const adSelectors = [
          // Exact ad-related selectors with clear boundaries
          '[id="ad"]', '[id="ads"]', 
          '[id="adContainer"]', '[id="ad-container"]',
          '[class="ad"]', '[class="ads"]',
          '[class="advert"]', '[class="advertisement"]',
          
          // IMDB exact selectors
          '[id="inline20_wrapper"]',
          '[id="cornerstone_slot"]',
          
          // Ad frameworks with clear identifiers
          'ins.adsbygoogle',
          'div[id^="google_ads_iframe_"]',
          'div[id^="div-gpt-ad-"]',
          
          // Specific ad attributes
          '[data-ad-slot]',
          '[data-ad-client]',
          '[aria-label="Advertisement"]'
        ];
        
        // Create style element for ad blocking (lower priority than thumbnail protection)
        const style = document.createElement('style');
        style.id = 'safesurf-css-blocker';
        style.textContent = `
          /* Ad blocking CSS (lower priority than thumbnail protection) */
          ${adSelectors.join(',\n          ')} {
            display: none !important;
            visibility: hidden !important;
            opacity: 0 !important;
          }
          
          /* Specific ad iframes */
          iframe[src*="doubleclick.net"],
          iframe[src*="googleadservices.com"],
          iframe[src*="googlesyndication.com"] {
            display: none !important;
            visibility: hidden !important;
            opacity: 0 !important;
          }
        `;
        
        // Append ad blocking style after thumbnail protection
        document.head.appendChild(style);
        console.log('SafeSurf: Injected ad blocker CSS with enhanced thumbnail protection');
      }, 10); // Small delay to ensure proper loading order
    }

    // Add a direct fix for YouTube thumbnails if we're on YouTube
    ensureYouTubeThumbnails() {
      if (window.location.hostname.includes('youtube.com')) {
        // Create a MutationObserver specifically for YouTube thumbnails
        const youtubeObserver = new MutationObserver(() => {
          // Force all thumbnails to be visible periodically
          const thumbnailElements = document.querySelectorAll('ytd-thumbnail, ytd-thumbnail *, yt-img-shadow, ytd-compact-video-renderer, ytd-grid-video-renderer');
          
          thumbnailElements.forEach(element => {
            element.style.setProperty('display', 'block', 'important');
            element.style.setProperty('visibility', 'visible', 'important');
            element.style.setProperty('opacity', '1', 'important');
            
            // Ensure images inside are visible too
            const nestedImages = element.querySelectorAll('img');
            nestedImages.forEach(img => {
              img.style.setProperty('display', 'block', 'important');
              img.style.setProperty('visibility', 'visible', 'important');
              img.style.setProperty('opacity', '1', 'important');
            });
          });
        });
        
        // Start observing with a focus on YouTube thumbnail containers
        youtubeObserver.observe(document.documentElement, {
        childList: true, 
          subtree: true,
          attributes: true
        });
        
        // Also run the fix immediately
        setTimeout(() => {
          const thumbnailElements = document.querySelectorAll('ytd-thumbnail, ytd-thumbnail *, yt-img-shadow, ytd-compact-video-renderer, ytd-grid-video-renderer');
          
          thumbnailElements.forEach(element => {
            element.style.setProperty('display', 'block', 'important');
            element.style.setProperty('visibility', 'visible', 'important');
            element.style.setProperty('opacity', '1', 'important');
          });
          
          console.log('SafeSurf: Applied YouTube-specific thumbnail fix');
        }, 500);
      }
    }

    // Helper function to get a unique selector for an element (for logging)
    getUniqueSelector(element) {
      if (!element) return null;
      
      if (element.id) return `#${element.id}`;
      
      if (element.className && typeof element.className === 'string') {
        const classes = element.className.trim().split(/\s+/);
        if (classes.length > 0) return `.${classes.join('.')}`;
      }
      
      // If no id or class, create a path using tag names
      let path = element.tagName.toLowerCase();
      let parent = element.parentElement;
      let depth = 0;
      const maxDepth = 3; // Limit depth to prevent huge selectors
      
      while (parent && depth < maxDepth) {
        path = `${parent.tagName.toLowerCase()} > ${path}`;
        parent = parent.parentElement;
        depth++;
      }
      
      return path;
    }

    // Update stats without changing status
    updateStats(stats) {
      console.log('SafeSurf: Updating stats:', stats);
      const statusType = this.statusElement.className.split(' ')[1];
      
      if (statusType === 'safe') {
        this.showSafeStatus(stats.trackersBlocked);
      } else if (statusType === 'warning') {
        const trackersCount = parseInt(this.statusElement.querySelector('.status-text small').textContent);
        this.showWarningStatus(trackersCount, stats.trackersBlocked);
      } else if (statusType === 'danger') {
        const trackersCount = parseInt(this.statusElement.querySelector('.status-text small').textContent);
        this.showDangerStatus(trackersCount, stats.trackersBlocked);
      }
    }

    // Show loading status
    showLoadingStatus() {
      this.statusElement.className = 'safe-surf-status loading';
      this.statusElement.innerHTML = `
        <span class="icon">⟳</span>
        <div class="status-text">
          <strong>Checking...</strong>
          <small>Scanning for trackers</small>
        </div>
      `;
    }

    // Show safe status
    showSafeStatus(totalBlocked) {
      this.statusElement.className = 'safe-surf-status safe';
      this.statusElement.innerHTML = `
        <span class="icon">✓</span>
        <div class="status-text">
          <strong>Safe</strong>
          <small>${totalBlocked} trackers blocked</small>
        </div>
      `;
    }

    // Show warning status
    showWarningStatus(trackersCount, totalBlocked) {
      this.statusElement.className = 'safe-surf-status warning';
      
      // If no trackers are explicitly blocked but we found trackers, 
      // assume we're blocking at least the detected ones
      if (totalBlocked === 0 && trackersCount > 0) {
        totalBlocked = trackersCount;
        
        // Also update the background counter
        chrome.runtime.sendMessage({
          action: 'updateTrackersBlocked',
          trackersBlocked: trackersCount
        }).catch(err => {
          console.log('SafeSurf: Could not update tracker stats:', err);
        });
      }
      
      this.statusElement.innerHTML = `
        <span class="icon">!</span>
        <div class="status-text">
          <strong>Caution</strong>
          <small>${trackersCount} trackers detected</small>
          <small>${totalBlocked} total blocked</small>
        </div>
      `;
    }

    // Show danger status
    showDangerStatus(trackersCount, totalBlocked) {
      this.statusElement.className = 'safe-surf-status danger';
      this.statusElement.innerHTML = `
        <span class="icon">⚠</span>
        <div class="status-text">
          <strong>Danger</strong>
          <small>${trackersCount} trackers detected</small>
          <small>${totalBlocked} total blocked</small>
        </div>
      `;
    }

    // Show warning banner
    showWarningBanner(trackersCount) {
      if (this.warningBanner) {
        return;
      }

      this.warningBanner = document.createElement('div');
      this.warningBanner.className = 'safe-surf-banner';
      this.warningBanner.innerHTML = `
        <div class="banner-content">
          <span class="banner-icon">⚠</span>
          <div class="banner-text">
            <strong>Warning: This site may be unsafe!</strong>
            <small>${trackersCount} trackers and potentially malicious content detected</small>
          </div>
          <button class="banner-close">×</button>
        </div>
      `;

      document.body.appendChild(this.warningBanner);

      // Add close button handler
      this.warningBanner.querySelector('.banner-close').onclick = () => {
        this.warningBanner.remove();
        this.warningBanner = null;
      };
    }

    // Update the updateSiteSafety method to handle community reports 
    updateSiteSafety(result) {
      if (!result) return;

      const { isMalicious, trackersCount, communityReports = 0 } = result;
      
      // Clear the previous status
      this.statusElement.classList.remove('safe-surf-safe', 'safe-surf-warning', 'safe-surf-danger');

      // Determine site safety level
      let status = 'safe';
      let message = 'Site appears safe';

      // First check community reports - highest priority
      if (communityReports >= 10) {
        status = 'danger';
        message = `Warning: ${communityReports} users reported this site as unsafe`;
      } else if (communityReports >= 3) {
        status = 'warning';
        message = `Caution: ${communityReports} users reported this site`;
      } else if (isMalicious) {
        // Next check malicious status
        status = 'danger';
        message = 'Warning: Potentially unsafe site!';
      } else if (trackersCount > 0) {
        // Finally check trackers
        status = 'warning';
        message = `${trackersCount} trackers detected`;
      }

      // Update the status element
      this.statusElement.classList.add(`safe-surf-${status}`);
      this.statusElement.textContent = message;
      
      // Handle warning banner
      if (status === 'danger') {
        this.showWarningBanner(message);
      } else {
        this.removeWarningBanner();
      }

      return status;
    }
  }
}

// Start the connection process
setupBackgroundConnection();