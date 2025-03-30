# Unnecessary Files Guide

When cleaning up your Safe Surf extension folder, consider removing the following types of files to reduce clutter and improve organization:

## System Files to Remove

- **desktop.ini**: Windows system file that defines folder settings (already deleted)
- **Thumbs.db**: Windows thumbnail cache files
- **.DS_Store**: macOS folder attribute files
- **._* files**: macOS resource fork files

## Development Files to Remove

- **node_modules/**: If present, this folder contains dependencies and can be very large
- **package-lock.json**: Only needed for development
- **.git/**: Git repository data (if you're not actively using git)
- **.gitignore**: Git configuration (if not using git)
- **.vscode/**: VS Code editor settings
- **.idea/**: IntelliJ/WebStorm settings

## Test and Build Files to Remove

- **tests/**: Test scripts not needed for production
- **dist/**: Build output directories (if separate from main files)
- **.map files**: Source map files used for debugging
- **build/**: Build artifacts
- **webpack.config.js**: Build configuration
- **babel.config.js**: JavaScript transpiler configuration

## Documentation Files to Consider

- Keep README.md and other documentation files that help explain the extension
- Remove any draft documentation or outdated notes

## Backup Files to Remove

- **~$** files: Temporary Microsoft Office backup files
- ***.bak**: Backup files
- ***.tmp**: Temporary files
- Files with duplicate names and different extensions (e.g., rules.json.old)

## Chrome Extension Specific

1. Keep these essential files:
   - manifest.json
   - background.js
   - content.js
   - popup.html and popup.js
   - rules.json
   - styles.css
   - icon.png (and any other icon sizes)
   - Any README files you want to maintain

2. Consider removing:
   - Any previous versions of files (backup copies)
   - Draft files or experimental features not in use
   - Development tools like hot reloaders
   - Unused permissions in manifest.json (not a file, but worth cleaning)

## Best Practices

- Before deleting files, create a backup of your entire extension
- Test the extension thoroughly after removing files
- Use the Chrome extension debugger to verify it still works properly
- Update your documentation to reflect the current state of the extension

Following this cleanup will result in a cleaner, more maintainable extension package that's ready for distribution. 