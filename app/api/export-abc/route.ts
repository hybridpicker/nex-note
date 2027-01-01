import { NextRequest, NextResponse } from 'next/server';
import { musicXmlToAbc } from '@/lib/abc-export';

// MuseScore writes no ABC, so Nex Note's own exporter is the only one.
export async function POST(req: NextRequest) {
  const { xml, filename } = await req.json() as { xml: string; filename?: string };
  if (!xml) return NextResponse.json({ error: 'No XML provided' }, { status: 400 });
  try {
    const baseName = (filename ?? 'score').replace(/\.(mxl|musicxml|xml|mscz|pdf|gp[456x]?)$/i, '');
    return new NextResponse(musicXmlToAbc(xml, filename), {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${baseName}.abc"`,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
