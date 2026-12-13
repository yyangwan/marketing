import { beforeEach, expect, it, vi } from "vitest";
import { DELETE, GET } from "./route";

const fixtures = vi.hoisted(() => ({
  context: vi.fn(),
  session: vi.fn(),
  deleteMany: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-genilink-project-id": "p" }) }));
vi.mock("@/lib/auth/service-context", () => ({ getServiceWorkspace: fixtures.context }));
vi.mock("@/lib/auth/service-auth", () => ({ getServiceSession: fixtures.session }));
vi.mock("@/lib/auth/workspace", () => ({ getCurrentWorkspace: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { contentPiece: fixtures } }));

const params = { params: Promise.resolve({ id: "piece" }) };
const req = new Request("http://localhost/api/content/piece");
const context = { workspaceId: "w", projectId: "p", role: "admin", userId: "u", scope: "project" };

beforeEach(() => {
  vi.resetAllMocks();
  fixtures.session.mockResolvedValue({ user: { id: "u" } });
  fixtures.context.mockResolvedValue(context);
});

it.each([{ role: "member" }, { projectId: "" }, { scope: "workspace" }, { userId: "other" }])(
  "refuses deletion when access is insufficient (%j)",
  async patch => {
    fixtures.context.mockResolvedValue({ ...context, ...patch });
    expect((await DELETE(req, params)).status).toBe(403);
    expect(fixtures.deleteMany).not.toHaveBeenCalled();
  }
);

it("restricts the mutation to one id, workspace and project", async () => {
  fixtures.deleteMany.mockResolvedValue({ count: 1 });
  expect((await DELETE(req, params)).status).toBe(200);
  expect(fixtures.deleteMany).toHaveBeenCalledWith({
    where: { id: "piece", workspaceId: "w", projectId: "p" },
  });
});

it("does not report success if no record matched", async () => {
  fixtures.deleteMany.mockResolvedValue({ count: 0 });
  expect((await DELETE(req, params)).status).toBe(404);
});

it("cannot read a piece from a different project in the same workspace", async () => {
  fixtures.findUnique.mockResolvedValue({ id: "piece", workspaceId: "w", projectId: "other" });
  expect((await GET(req, params)).status).toBe(404);
});
