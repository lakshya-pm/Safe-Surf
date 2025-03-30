# Rules System Documentation

## Overview

`rules.json` is a critical component that defines the patterns used by the declarativeNetRequest API to block trackers and malicious content. These rules are structured in a specific format required by Chrome's extension API.

## Rule Structure

Each rule in the file follows this structure:

```json
{
  "id": 123,           // Unique identifier for the rule
  "priority": 1,       // Priority level (higher numbers take precedence)
  "action": {
    "type": "block"    // Action to take (block, allow, redirect, etc.)
  },
  "condition": {
    "urlFilter": "||example-tracker.com",        // URL pattern to match
    "resourceTypes": ["script", "image", "xmlhttprequest", "sub_frame"] // Types of resources to apply the rule to
  }
}
```

## Rule Categories

The rules are organized by ID ranges:

- **IDs 1-100**: Standard tracker blocking (analytics, ad networks)
- **IDs 101-200**: Ad network domains
- **IDs 201-999**: Additional tracking protection
- **IDs 1000+**: Malicious website protection

## Pattern Format

URL filters use a specific syntax:

- `||domain.com` - Matches the domain and all subdomains
- `|https://exact.com/path|` - Matches the exact URL
- `*partial*match*` - Matches URLs containing the fragments
- `/regex_pattern/` - Matches based on regular expressions

## Resource Types

Rules can target specific resource types:

- `script` - JavaScript files
- `image` - Image files
- `xmlhttprequest` - Background HTTP requests
- `sub_frame` - Embedded iframes
- `main_frame` - Main page loads
- `stylesheet` - CSS files
- `other` - Miscellaneous resources

## Technical Implementation

- **Integration**: Rules are loaded by background.js and submitted to Chrome's declarativeNetRequest API
- **Dynamic Updates**: Rules can be updated at runtime using `updateDynamicRules()`
- **Limitations**: Chrome extensions have a limit of about 5,000 dynamic rules
- **Performance**: Rules are evaluated by Chrome's native code, making them very efficient

## Maintenance

When maintaining the rules.json file:

- Ensure each rule has a unique ID
- Validate JSON format (no comments, proper syntax)
- Test new rules thoroughly before deployment
- Group related rules together for easier management

## Best Practices

- Use the most specific pattern that works
- Prefer domain blocking (||example.com) over generic patterns
- Target only necessary resource types to improve performance
- Test rules to avoid false positives that could break websites 