# Safe Surf Deployment Guide

This guide explains how to set up the Safe Surf extension with the community report server.

## Local Development Setup

### 1. Server Setup

First, set up the community reports server:

```bash
# Navigate to server directory
cd server

# Install dependencies
npm install

# Create .env file by copying the example
cp .env.example .env

# Edit .env to set MongoDB connection string
# For local development, you can use:
# MONGODB_URI=mongodb://localhost:27017/safesurfdb

# Start MongoDB (if running locally)
# Windows: Start MongoDB service or run from installation directory
# Linux/Mac: mongod --dbpath /path/to/data/directory

# Start the server in development mode
npm run dev
```

Your server should now be running at http://localhost:3000

### 2. Extension Setup

The extension is already configured to connect to a local server at `http://localhost:3000`. If using a different URL, update these files:

- `background.js`: Change the `API_BASE_URL` constant
- `popup.js`: Change the `API_BASE_URL` constant

### 3. Load the Extension in Chrome

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" in the top-right corner
3. Click "Load unpacked" and select the extension folder
4. The Safe Surf icon should appear in your toolbar

## Production Deployment

### 1. Server Deployment

#### Option A: Deploying to Heroku

1. Create a Heroku account if you don't have one
2. Install the Heroku CLI
3. Create a new app:
   ```
   heroku create safe-surf-server
   ```
4. Set up MongoDB (either MongoDB Atlas or Heroku add-on):
   ```
   # Using MongoDB Atlas
   heroku config:set MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/safesurfdb
   ```
5. Deploy the server:
   ```
   git subtree push --prefix server heroku main
   ```

#### Option B: Deploying to DigitalOcean/AWS/etc.

1. Create a VM instance
2. Install Node.js and MongoDB
3. Clone the repository and navigate to the server directory
4. Install dependencies: `npm install --production`
5. Set up environment variables in a `.env` file or directly on the server
6. Start the server: `npm start` (or use a process manager like PM2)

### 2. Extension Deployment for Production

1. Update API URLs in the extension files:
   - Edit `background.js` and change `API_BASE_URL` to your production server URL
   - Edit `popup.js` and change `API_BASE_URL` to your production server URL
   
2. Create a production build:
   - Zip the entire extension directory
   - Make sure to exclude any unnecessary files (`.git`, etc.)

3. Distribute the extension:
   - For private distribution: Share the ZIP file
   - For Chrome Web Store: Follow the Chrome developer guide to publish the extension

## Updating the Extension

When you make changes to the extension:

1. If you change the server API, update both the server code and extension API calls
2. After making changes, reload the extension in Chrome:
   - Go to `chrome://extensions/`
   - Find Safe Surf and click the refresh icon
   - Or toggle the extension off and on

## Monitoring and Maintenance

### Server Monitoring

- Check server logs for errors
- Monitor database growth
- Set up backups for the MongoDB database

### Extension Updates

- When updating the extension, increment the version in manifest.json
- Test thoroughly before distribution
- Update all users with the new version

## Troubleshooting

### Common Issues

1. **CORS Errors**: If the extension can't connect to the server, check that CORS is properly configured in the server.

2. **MongoDB Connection Issues**: Verify that the MongoDB connection string is correct and that the database is accessible.

3. **Extension Not Working**: Check the browser console for errors. You may need to reload the extension.

4. **API Changes**: If you change the API endpoints, make sure to update both the server and extension code. 