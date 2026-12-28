import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function generateSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await doc.embedFont(StandardFonts.HelveticaOblique);

  // Page 1: Project Proposal
  const page1 = doc.addPage([612, 792]);
  page1.drawRectangle({
    x: 0,
    y: 716,
    width: 612,
    height: 76,
    color: rgb(0.09, 0.14, 0.25),
  });
  page1.drawText('PDF Local Studio', {
    x: 48,
    y: 750,
    size: 22,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });
  page1.drawText('Offline Product Proposal & Sample Document', {
    x: 48,
    y: 730,
    size: 11,
    font: helvetica,
    color: rgb(0.78, 0.85, 0.96),
  });

  page1.drawText('1. Executive Summary', {
    x: 48,
    y: 668,
    size: 15,
    font: helveticaBold,
    color: rgb(0.1, 0.15, 0.24),
  });

  const bodyLines = [
    'This document runs 100% locally in your browser with zero cloud uploads.',
    'Try switching to "Edit Text" mode to click and edit any line directly on this page.',
    'You can also add new text boxes, highlight clauses, draw freehand annotations,',
    'whiteout sensitive values, place shapes, insert images, or add your signature.',
  ];
  let y = 640;
  for (const line of bodyLines) {
    page1.drawText(line, {
      x: 48,
      y,
      size: 11,
      font: helvetica,
      color: rgb(0.22, 0.26, 0.34),
    });
    y -= 20;
  }

  // Details table box
  page1.drawRectangle({
    x: 48,
    y: 430,
    width: 516,
    height: 110,
    borderColor: rgb(0.82, 0.85, 0.9),
    borderWidth: 1,
    color: rgb(0.97, 0.98, 1),
  });
  page1.drawText('Client Name:', { x: 68, y: 508, size: 11, font: helveticaBold, color: rgb(0.15, 0.2, 0.28) });
  page1.drawText('Acme Innovations Co., Ltd.', { x: 200, y: 508, size: 11, font: helvetica, color: rgb(0.15, 0.2, 0.28) });

  page1.drawText('Project Code:', { x: 68, y: 482, size: 11, font: helveticaBold, color: rgb(0.15, 0.2, 0.28) });
  page1.drawText('PLS-2026-OFFLINE', { x: 200, y: 482, size: 11, font: helvetica, color: rgb(0.15, 0.2, 0.28) });

  page1.drawText('Total Budget:', { x: 68, y: 456, size: 11, font: helveticaBold, color: rgb(0.15, 0.2, 0.28) });
  page1.drawText('$12,500.00 USD', { x: 200, y: 456, size: 11, font: helvetica, color: rgb(0.15, 0.2, 0.28) });

  page1.drawText('2. Key Deliverables', {
    x: 48,
    y: 386,
    size: 15,
    font: helveticaBold,
    color: rgb(0.1, 0.15, 0.24),
  });

  const bullets = [
    '- Local PDF rendering powered by Mozilla PDF.js (bundled offline worker)',
    '- Client-side PDF export powered by pdf-lib (no server required)',
    '- In-place text replacement, highlighting, whiteout, shapes, and freehand ink',
    '- Drag-and-drop page reordering, rotation, duplication, deletion, and PDF merging',
  ];
  y = 358;
  for (const b of bullets) {
    page1.drawText(b, {
      x: 56,
      y,
      size: 11,
      font: helvetica,
      color: rgb(0.22, 0.26, 0.34),
    });
    y -= 22;
  }

  page1.drawLine({
    start: { x: 48, y: 160 },
    end: { x: 248, y: 160 },
    thickness: 1,
    color: rgb(0.45, 0.5, 0.58),
  });
  page1.drawText('Authorized Signature', {
    x: 48,
    y: 142,
    size: 10,
    font: helveticaOblique,
    color: rgb(0.4, 0.45, 0.52),
  });

  page1.drawLine({
    start: { x: 340, y: 160 },
    end: { x: 540, y: 160 },
    thickness: 1,
    color: rgb(0.45, 0.5, 0.58),
  });
  page1.drawText('Date: December 28, 2026', {
    x: 340,
    y: 142,
    size: 10,
    font: helveticaOblique,
    color: rgb(0.4, 0.45, 0.52),
  });

  page1.drawText('Page 1 of 2  |  Generated locally by PDF Local Studio', {
    x: 48,
    y: 40,
    size: 9,
    font: helvetica,
    color: rgb(0.55, 0.58, 0.65),
  });

  // Page 2: Terms & Checklist
  const page2 = doc.addPage([612, 792]);
  page2.drawText('3. Privacy & Offline Architecture', {
    x: 48,
    y: 724,
    size: 16,
    font: helveticaBold,
    color: rgb(0.1, 0.15, 0.24),
  });

  const p2Lines = [
    'Every file you open stays strictly in your local device memory.',
    'There are no remote API calls, no analytics beacons, and no cloud storage.',
    'When you click Export PDF, your browser constructs a brand-new binary PDF',
    'directly on your machine and triggers a local download.',
  ];
  y = 690;
  for (const line of p2Lines) {
    page2.drawText(line, {
      x: 48,
      y,
      size: 11,
      font: helvetica,
      color: rgb(0.22, 0.26, 0.34),
    });
    y -= 20;
  }

  page2.drawText('Notes Area (Try drawing or adding sticky text here):', {
    x: 48,
    y: 560,
    size: 12,
    font: helveticaBold,
    color: rgb(0.15, 0.2, 0.28),
  });
  page2.drawRectangle({
    x: 48,
    y: 340,
    width: 516,
    height: 205,
    borderColor: rgb(0.75, 0.79, 0.85),
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });

  page2.drawText('Page 2 of 2  |  Generated locally by PDF Local Studio', {
    x: 48,
    y: 40,
    size: 9,
    font: helvetica,
    color: rgb(0.55, 0.58, 0.65),
  });

  return await doc.save();
}
