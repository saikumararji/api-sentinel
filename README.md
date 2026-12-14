# API Sentinel — API Monitoring & Failure Detection Platform

API Sentinel is a full-stack API monitoring platform that periodically checks registered API endpoints, detects failures, tracks response times, and manages incidents automatically.

## Features

### Authentication
- User registration and login
- Password hashing with bcrypt
- JWT-based authentication
- User-specific endpoint access

### Endpoint Management
- Register GET and POST endpoints
- Configure monitoring intervals
- Configure request timeouts
- Set expected HTTP status codes
- Edit, pause, resume, and delete endpoints

### API Monitoring
- Automatic scheduled API checks
- Manual API testing
- HTTP status and response-time tracking
- Success and failure history
- Error message tracking

### Incident Management
- Detect repeated scheduled failures
- Create an incident after three consecutive failures
- Automatically resolve incidents after a successful scheduled check
- View open and resolved incidents

### Dashboard
- Total monitored endpoints
- Operational endpoints
- Down endpoints
- Open incidents
- Recent incident information

## Screenshots

### 1. Main Dashboard and Resolved Incident

![Main dashboard and resolved incident](screenshots/Main%20dashboard%20and%20resolved%20incident.png)

### 2. API Check History

![API check history](screenshots/API%20check%20history.png)

### 3. Adding a Monitored API

![Adding a monitored API](screenshots/Adding%20a%20monitored%20API.png)

### 4. Editing an API Endpoint

![Editing an API endpoint](screenshots/Editing%20an%20API%20endpoint.png)

### 5. Login Interface

![Login interface](screenshots/Login%20interface.png)

### 6. Account Registration

![Account registration](screenshots/Account%20registration.png)

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcrypt |
| HTTP Requests | Axios |
| Scheduler | node-cron |
| Testing | Jest, Supertest |
| Version Control | Git, GitHub |

## Project Structure

```text
api-sentinel/
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── tests/
│   │   └── health.test.js
│   ├── utils/
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   └── server.js
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── App.css
│   ├── package.json
│   └── index.html
│
├── screenshots/
│   ├── Main dashboard and resolved incident.png
│   ├── API check history.png
│   ├── Adding a monitored API.png
│   ├── Editing an API endpoint.png
│   ├── Login interface.png
│   └── Account registration.png
│
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js
- npm
- MongoDB Atlas account or MongoDB instance
- Git

### 1. Clone the repository

```bash
git clone https://github.com/saikumararji/api-sentinel.git
cd api-sentinel
```

### 2. Configure the backend

```bash
cd backend
npm install
```

Create a `.env` file inside the backend folder:

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_random_secret
NODE_ENV=development
```

Never commit your `.env` file or expose database credentials and JWT secrets.

### 3. Start the backend

```bash
npm run dev
```

Backend URL:

```text
http://localhost:5000
```

Health endpoint:

```text
http://localhost:5000/api/health
```

### 4. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL displayed in your terminal, usually:

```text
http://localhost:5173
```

## Automated Tests

Run backend tests:

```bash
cd backend
npm test
```

Current automated tests cover:

- Health endpoint response.
- Authentication protection for endpoint access.

## Incident Detection Logic

1. The scheduler checks endpoints according to their configured monitoring interval.
2. Each scheduled check records its result and response time.
3. Three consecutive scheduled failures trigger an incident.
4. A successful scheduled check resolves an open incident.

Manual checks are recorded separately and do not count toward automatic incident detection or uptime calculations.

## Security Considerations

- Passwords are hashed using bcrypt.
- Protected routes use JWT authentication.
- Endpoint access is restricted by user.
- Target URL validation is implemented to reduce SSRF risks.
- Request redirects and response sizes are restricted.

This is an internship assessment MVP, not a production-hardened monitoring service. Additional SSRF protections, DNS rebinding prevention, rate limiting, and deployment security hardening are still required.

## Current Test Results

- Health endpoint: Passed
- Unauthenticated endpoint access: Passed

## Future Improvements

- Response-time charts and historical analytics
- Email notifications for incidents
- More comprehensive automated tests
- Production-grade SSRF protection
- Deployment and monitoring infrastructure

## Author

**Saikumar Arji**

- GitHub: https://github.com/saikumararji
- LinkedIn: https://www.linkedin.com/in/saikumar-arji-650922220

---

*Built as a Software Developer Internship Assessment Project.*