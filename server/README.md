# Safe Surf Server

This is the backend server that powers the community-based report feature of the Safe Surf browser extension.

## Features

- Stores user-submitted website safety reports
- Provides API to query report data for domains
- Allows categorization of unsafe websites
- Aggregates report statistics for better threat detection

## Tech Stack

- Node.js + Express
- MongoDB for data storage
- REST API design

## Setup Instructions

### Prerequisites

- Node.js (v14 or later)
- MongoDB (v4.4 or later)

### Installation

1. Install dependencies:
   ```
   cd server
   npm install
   ```

2. Configure environment variables:
   - Copy `.env.example` to `.env` (or create a new `.env` file)
   - Update MongoDB connection string in `.env` file

3. Start the server in development mode:
   ```
   npm run dev
   ```

4. For production:
   ```
   npm start
   ```

## API Endpoints

### `GET /api/reports/count/:domain`

Returns the total count of reports for a specific domain.

**Response:**
```json
{
  "domain": "example.com",
  "count": 5
}
```

### `GET /api/reports/summary/:domain`

Returns a summary of reports by category for a specific domain.

**Response:**
```json
{
  "domain": "example.com",
  "summary": [
    { "_id": "phishing", "count": 3 },
    { "_id": "scam", "count": 2 }
  ]
}
```

### `POST /api/reports`

Submits a new report.

**Request body:**
```json
{
  "url": "https://example.com/page",
  "category": "phishing",
  "description": "This site tried to steal my login information",
  "reporterExtensionId": "unique_extension_id"
}
```

**Response:**
```json
{
  "message": "Report submitted successfully",
  "report": {
    "url": "https://example.com/page",
    "domain": "example.com",
    "category": "phishing",
    "description": "This site tried to steal my login information",
    "reporterExtensionId": "unique_extension_id",
    "timestamp": "2023-08-15T14:28:32.512Z",
    "_id": "64db1c60a5c2e3b5d89f31c8"
  }
}
```

## Integration with Safe Surf Extension

The Safe Surf extension communicates with this server to:

1. Check if a site has been reported by other users
2. Submit new reports when users identify malicious sites
3. Display community report counts in the extension popup

## Deployment

For production deployment, you'll need:

1. A MongoDB database (Atlas or self-hosted)
2. A server to host the Node.js application (Heroku, DigitalOcean, AWS, etc.)
3. Update the `API_BASE_URL` in the extension files to point to your deployed server 