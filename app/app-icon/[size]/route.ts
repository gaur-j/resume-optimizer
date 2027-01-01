import path from "node:path";
import sharp from "sharp";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
) {
  const { size } = await params;
  if (size !== "192" && size !== "512")
    return new Response(null, { status: 404 });
  const png = await sharp(path.join(process.cwd(), "public/site.svg"))
    .resize(Number(size), Number(size))
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
}
