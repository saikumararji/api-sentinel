
const request = require("supertest");
const app = require("../server");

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

});
