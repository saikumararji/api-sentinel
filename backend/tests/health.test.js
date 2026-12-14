require("dotenv").config();
const mongoose = require("mongoose");

const request = require("supertest");
const app = require("../server");
const testEmail = `test-user-${Date.now()}@api-sentinel.test`;

beforeAll(async () => {
  await mongoose.connect(process.env.TEST_MONGODB_URI);
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe("API Sentinel health endpoint", () => {
  test("returns service health", async () => {
    const response = await request(app).get("/api/health");

    expect(response.statusCode).toBe(200);
    expect(response.body.status).toBe("OK");
    expect(response.body.service).toBe("API Sentinel Backend");
    expect(response.body.timestamp).toBeDefined();
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });


test("blocks endpoint access without authentication", async () => {
  const response = await request(app).get("/api/endpoints");

  expect(response.statusCode).toBe(401);
  expect(response.body.message).toBe("Authentication required");
});


  test("rejects login when email and password are missing", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({});

    expect(response.statusCode).toBe(400);
    expect(response.body.message).toBe("Email and password are required");
  });

  test("rejects login with invalid credentials", async () => {
  const response = await request(app)
    .post("/api/auth/login")
    .send({
      email: "missing-user@api-sentinel.test",
      password: "WrongPassword123!"
    });

  expect(response.statusCode).toBe(401);
  expect(response.body.message).toBe("Invalid email or password");
});

    test("registers a new user successfully", async () => {
  const response = await request(app)
    .post("/api/auth/register")
    .send({
      name: "Test User",
      email: testEmail,
      password: "TestPassword123!"
    });

  expect(response.statusCode).toBe(201);
  expect(response.body.message).toBe("Registration successful");
  expect(response.body.token).toBeDefined();
  expect(response.body.user.email).toBe(testEmail);
});

    test("logs in successfully with registered credentials", async () => {
  const response = await request(app)
    .post("/api/auth/login")
    .send({
      email: testEmail,
      password: "TestPassword123!"
    });

  expect(response.statusCode).toBe(200);
  expect(response.body.message).toBe("Login successful");
  expect(response.body.token).toBeDefined();
  expect(response.body.user.email).toBe(testEmail);
});

});
