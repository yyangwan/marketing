import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getServiceSession } from "@/lib/auth/service-auth";
import { getCurrentWorkspace } from "@/lib/auth/workspace";
import { getServiceWorkspace } from "@/lib/auth/service-context";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServiceSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const ws = (await headers()).get("x-genilink-project-id") ? await getServiceWorkspace() : getCurrentWorkspace(session);
  if (!ws) {
    return NextResponse.json({ error: "no_workspace" }, { status: 403 });
  }

  const { id } = await params;
  const piece = await prisma.contentPiece.findUnique({
    where: { id },
    include: { platformContents: true },
  });

  if (!piece || piece.workspaceId !== ws.workspaceId || (ws.projectId && piece.projectId !== ws.projectId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(piece);
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServiceSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const ws = (await headers()).get("x-genilink-project-id") ? await getServiceWorkspace() : getCurrentWorkspace(session);
  if (!ws) {
    return NextResponse.json({ error: "no_workspace" }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json();

  // Verify ownership
  const existing = await prisma.contentPiece.findUnique({
    where: { id },
    include: {},
  });
  if (!existing || existing.workspaceId !== ws.workspaceId || (ws.projectId && existing.projectId !== ws.projectId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Update platform content if provided
  if (body.platformContent) {
    const { platform, content } = body.platformContent;
    if (platform) {
      await prisma.platformContent.upsert({
        where: {
          contentPieceId_platform: { contentPieceId: id, platform },
        },
        create: { contentPieceId: id, platform, content },
        update: { content },
      });
    }
  }

  const piece = await prisma.contentPiece.update({
    where: { id },
    data: { title: body.title, status: body.status },
    include: { platformContents: true },
  });

  return NextResponse.json(piece);
}

// Restrict whole-piece deletion to verified, project-scoped service requests.
// The portal checks membership, billing and delete permission before signing.
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServiceSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const ws = await getServiceWorkspace();
  if (!ws?.projectId || ws.scope !== "project" || ws.userId !== session.user.id ||
      !["owner", "admin"].includes(ws.role)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "invalid_content_id" }, { status: 400 });
  const { count } = await prisma.contentPiece.deleteMany({
    where: { id, workspaceId: ws.workspaceId, projectId: ws.projectId },
  });
  if (!count) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
