import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clinic, privacyNotice, dataAuthorizationLabel, clinicalConsentLabel } from './clinic';

export type PdfData = {
  id: string; title: string; procedureType: string; body: string;
  patientName: string; patientDocument: string; authorizerName: string; authorizerDocument: string;
  relationship: string; consentDate: string; submittedAt: Date;
  signature: { bytes: Uint8Array; type: 'image/png' | 'image/jpeg' };
  signatureMethod: 'drawn' | 'typed';
  photo?: { bytes: Uint8Array; type: 'image/png' | 'image/jpeg' };
  ip?: string | null;
  policyVersion: string;
};

export type RevocationData = {
  id: string; title: string; procedureType: string;
  patientName: string; patientDocument: string;
  submittedAt: Date; revokedAt: Date; revokedBy: string; reason: string; originalSha256: string | null;
};

/** Paleta clínica coherente con la interfaz de Clara. */
const COLORS = {
  navy: rgb(23 / 255, 62 / 255, 72 / 255),       // #173e48
  navyDark: rgb(16 / 255, 48 / 255, 57 / 255),   // #103039
  ink: rgb(32 / 255, 58 / 255, 64 / 255),        // #203a40
  slate: rgb(74 / 255, 98 / 255, 103 / 255),     // #4a6267
  muted: rgb(116 / 255, 137 / 255, 141 / 255),   // #74898d
  green: rgb(32 / 255, 138 / 255, 115 / 255),    // #208a73
  mint: rgb(214 / 255, 238 / 255, 231 / 255),    // #d6eee7
  mintLight: rgb(238 / 255, 248 / 255, 244 / 255), // #eef8f4
  cardBg: rgb(247 / 255, 250 / 255, 249 / 255),  // #f7faf9
  line: rgb(218 / 255, 230 / 255, 226 / 255),    // #dae6e2
  white: rgb(1, 1, 1),
  headerSub: rgb(186 / 255, 221 / 255, 211 / 255), // #baddd3
  danger: rgb(155 / 255, 44 / 255, 44 / 255),    // #9b2c2c
  dangerBg: rgb(253 / 255, 242 / 255, 242 / 255), // #fdf2f2
  dangerLine: rgb(243 / 255, 200 / 255, 200 / 255),
};

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 44;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_H = 54;
const BOTTOM_LIMIT = FOOTER_H + 14;

/** Las fuentes se leen una vez por proceso, no en cada envío. */
let fontBytes: { regular: Uint8Array; bold: Uint8Array } | undefined;
function fonts() {
  if (!fontBytes) {
    const dir = join(process.cwd(), 'src', 'assets', 'fonts');
    fontBytes = {
      regular: new Uint8Array(readFileSync(join(dir, 'DejaVuSans.ttf'))),
      bold: new Uint8Array(readFileSync(join(dir, 'DejaVuSans-Bold.ttf'))),
    };
  }
  return fontBytes;
}

/**
 * Busca un logo personalizado (PNG o JPG) en CLINIC_LOGO_PATH, src/assets/logo.(png|jpg)
 * o public/logo.(png|jpg). Si no existe ninguno, el PDF dibuja un emblema clínico vectorial.
 */
function loadClinicLogo(): { bytes: Uint8Array; type: 'png' | 'jpg' } | null {
  const candidates = [
    process.env.CLINIC_LOGO_PATH?.trim(),
    join(process.cwd(), 'src', 'assets', 'logo.png'),
    join(process.cwd(), 'src', 'assets', 'logo.jpg'),
    join(process.cwd(), 'src', 'assets', 'logo.jpeg'),
    join(process.cwd(), 'public', 'logo.png'),
    join(process.cwd(), 'public', 'logo.jpg'),
    join(process.cwd(), 'public', 'logo.jpeg'),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const bytes = new Uint8Array(readFileSync(candidate));
      const isPng = bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isJpg = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
      if (isPng) return { bytes, type: 'png' };
      if (isJpg) return { bytes, type: 'jpg' };
    } catch {
      // Si el archivo no es legible, usa el emblema vectorial por defecto.
    }
  }
  return null;
}

const bogota = (date: Date) =>
  new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'America/Bogota' }).format(date);

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of trimmed.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        current = next;
      } else if (!current) {
        // Palabra más ancha que la columna (p. ej. un hash SHA-256 o URL larga)
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Dibuja un emblema clínico vectorial limpio cuando no hay archivo de logo configurado. */
function drawDefaultEmblem(page: PDFPage, x: number, y: number, size: number, accent: RGB) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  // Fondo circular translúcido claro sobre el encabezado oscuro
  page.drawCircle({
    x: cx,
    y: cy,
    size: size / 2,
    color: COLORS.white,
    borderColor: COLORS.mint,
    borderWidth: 1.5,
  });
  // Aro interior sutil
  page.drawCircle({
    x: cx,
    y: cy,
    size: size / 2 - 4,
    borderColor: accent,
    borderWidth: 0.75,
  });
  // Cruz clínica estilizada
  const armLen = size * 0.44;
  const armThick = size * 0.14;
  page.drawRectangle({
    x: cx - armThick / 2,
    y: cy - armLen / 2,
    width: armThick,
    height: armLen,
    color: accent,
  });
  page.drawRectangle({
    x: cx - armLen / 2,
    y: cy - armThick / 2,
    width: armLen,
    height: armThick,
    color: COLORS.navy,
  });
  // Punto central de unión
  page.drawRectangle({
    x: cx - armThick / 2,
    y: cy - armThick / 2,
    width: armThick,
    height: armThick,
    color: accent,
  });
}

/** Dibuja una marca de verificación vectorial dentro de un recuadro. */
function drawCheckBadge(page: PDFPage, x: number, y: number, size: number, color: RGB) {
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    color,
  });
  // Check blanco en dos trazos
  page.drawLine({
    start: { x: x + size * 0.22, y: y + size * 0.50 },
    end: { x: x + size * 0.44, y: y + size * 0.26 },
    thickness: 1.5,
    color: COLORS.white,
  });
  page.drawLine({
    start: { x: x + size * 0.42, y: y + size * 0.27 },
    end: { x: x + size * 0.80, y: y + size * 0.74 },
    thickness: 1.5,
    color: COLORS.white,
  });
}

type DocContext = {
  pdf: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  accent: RGB;
  headerTag: string;
  referenceId: string;
  page: PDFPage;
  y: number;
  logoImage: PDFImage | null;
};

async function createDocContext(
  pdfTitle: string,
  date: Date,
  headerTag: string,
  referenceId: string,
  accent: RGB
): Promise<DocContext> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfTitle);
  pdf.setProducer('Clara');
  pdf.setCreator(clinic.name);
  pdf.setCreationDate(date);
  pdf.setModificationDate(date);
  pdf.registerFontkit(fontkit);
  const { regular, bold } = fonts();
  const regularFont = await pdf.embedFont(regular);
  const boldFont = await pdf.embedFont(bold);

  const logoData = loadClinicLogo();
  let logoImage: PDFImage | null = null;
  if (logoData) {
    logoImage = logoData.type === 'png' ? await pdf.embedPng(logoData.bytes) : await pdf.embedJpg(logoData.bytes);
  }

  const page = pdf.addPage([PAGE_W, PAGE_H]);
  return {
    pdf,
    regular: regularFont,
    bold: boldFont,
    accent,
    headerTag,
    referenceId,
    page,
    y: PAGE_H,
    logoImage,
  };
}

function addContinuationPage(ctx: DocContext) {
  const page = ctx.pdf.addPage([PAGE_W, PAGE_H]);
  ctx.page = page;
  // Encabezado compacto en páginas 2+
  page.drawRectangle({ x: 0, y: PAGE_H - 4, width: PAGE_W, height: 4, color: ctx.accent });
  const headerY = PAGE_H - 28;
  page.drawText(clinic.name, { x: MARGIN, y: headerY, font: ctx.bold, size: 8.5, color: COLORS.navy });
  const tagW = ctx.bold.widthOfTextAtSize(ctx.headerTag, 7.5);
  page.drawText(ctx.headerTag, { x: PAGE_W - MARGIN - tagW, y: headerY, font: ctx.bold, size: 7.5, color: ctx.accent });
  page.drawLine({
    start: { x: MARGIN, y: headerY - 9 },
    end: { x: PAGE_W - MARGIN, y: headerY - 9 },
    thickness: 0.7,
    color: COLORS.line,
  });
  ctx.y = headerY - 26;
}

function ensureSpace(ctx: DocContext, needed: number) {
  if (ctx.y - needed < BOTTOM_LIMIT) addContinuationPage(ctx);
}

/** Encabezado principal de la primera página con logo, datos de la clínica y distintivo del documento. */
function drawFirstPageHeader(ctx: DocContext, docSubtitle: string, dateLabel: string) {
  const headerH = 88;
  const topY = PAGE_H - headerH;

  // Banda principal azul clínica
  ctx.page.drawRectangle({ x: 0, y: topY, width: PAGE_W, height: headerH, color: COLORS.navy });
  // Franja decorativa lateral sutil
  ctx.page.drawRectangle({ x: 0, y: topY - 3, width: PAGE_W, height: 3, color: ctx.accent });

  // Logo (imagen personalizada o emblema vectorial)
  const logoSize = 44;
  const logoX = MARGIN;
  const logoY = topY + (headerH - logoSize) / 2;

  if (ctx.logoImage) {
    // Recuadro blanco limpio detrás del logo para que resalte sin importar su transparencia
    ctx.page.drawRectangle({
      x: logoX,
      y: logoY,
      width: logoSize,
      height: logoSize,
      color: COLORS.white,
    });
    const fit = ctx.logoImage.scaleToFit(logoSize - 6, logoSize - 6);
    ctx.page.drawImage(ctx.logoImage, {
      x: logoX + (logoSize - fit.width) / 2,
      y: logoY + (logoSize - fit.height) / 2,
      width: fit.width,
      height: fit.height,
    });
  } else {
    drawDefaultEmblem(ctx.page, logoX, logoY, logoSize, ctx.accent);
  }

  // Datos de la clínica (izquierda, junto al logo)
  const textX = logoX + logoSize + 14;
  const rightColW = 165;
  const maxClinicW = CONTENT_W - (logoSize + 14) - rightColW - 10;

  const clinicLines = wrapText(clinic.name, ctx.bold, 13, maxClinicW).slice(0, 2);
  let textY = topY + headerH - 27;
  for (const line of clinicLines) {
    ctx.page.drawText(line, { x: textX, y: textY, font: ctx.bold, size: 13, color: COLORS.white });
    textY -= 15;
  }

  const metaParts: string[] = [];
  if (clinic.nit) metaParts.push(`NIT ${clinic.nit}`);
  if (clinic.address) metaParts.push(clinic.address);
  if (metaParts.length > 0) {
    const metaLines = wrapText(metaParts.join('  ·  '), ctx.regular, 8, maxClinicW).slice(0, 2);
    for (const line of metaLines) {
      ctx.page.drawText(line, { x: textX, y: textY, font: ctx.regular, size: 8, color: COLORS.headerSub });
      textY -= 11;
    }
  }

  // Bloque derecho: etiqueta del documento + fecha + referencia corta
  const badgeText = ctx.headerTag;
  const badgePadX = 10;
  const badgeH = 19;
  const badgeW = Math.min(rightColW, ctx.bold.widthOfTextAtSize(badgeText, 7.5) + badgePadX * 2);
  const badgeX = PAGE_W - MARGIN - badgeW;
  const badgeY = topY + headerH - 33;

  ctx.page.drawRectangle({ x: badgeX, y: badgeY, width: badgeW, height: badgeH, color: ctx.accent });
  const textW = ctx.bold.widthOfTextAtSize(badgeText, 7.5);
  ctx.page.drawText(badgeText, {
    x: badgeX + (badgeW - textW) / 2,
    y: badgeY + 6,
    font: ctx.bold,
    size: 7.5,
    color: COLORS.white,
  });

  const subW = ctx.regular.widthOfTextAtSize(docSubtitle, 7.5);
  ctx.page.drawText(docSubtitle, {
    x: PAGE_W - MARGIN - subW,
    y: badgeY - 14,
    font: ctx.regular,
    size: 7.5,
    color: COLORS.headerSub,
  });

  const dateW = ctx.regular.widthOfTextAtSize(dateLabel, 7.5);
  ctx.page.drawText(dateLabel, {
    x: PAGE_W - MARGIN - dateW,
    y: badgeY - 25,
    font: ctx.regular,
    size: 7.5,
    color: COLORS.white,
  });

  ctx.y = topY - 26;
}

/** Título principal del documento y píldora de procedimiento. */
function drawDocumentHeading(ctx: DocContext, title: string, procedureType: string, pillBg: RGB, pillText: RGB) {
  const titleLines = wrapText(title, ctx.bold, 15.5, CONTENT_W);
  ensureSpace(ctx, titleLines.length * 21 + 32);
  for (const line of titleLines) {
    ctx.page.drawText(line, { x: MARGIN, y: ctx.y, font: ctx.bold, size: 15.5, color: COLORS.navy });
    ctx.y -= 21;
  }

  // Píldora del tipo de procedimiento
  const pillLabel = `Procedimiento: ${procedureType}`;
  const pillFontSize = 8.5;
  const pillW = Math.min(CONTENT_W, ctx.bold.widthOfTextAtSize(pillLabel, pillFontSize) + 20);
  const pillH = 21;
  const pillY = ctx.y - pillH + 5;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: pillY,
    width: pillW,
    height: pillH,
    color: pillBg,
    borderColor: COLORS.line,
    borderWidth: 0.7,
  });
  ctx.page.drawRectangle({ x: MARGIN, y: pillY, width: 3, height: pillH, color: pillText });
  ctx.page.drawText(pillLabel, {
    x: MARGIN + 10,
    y: pillY + 7,
    font: ctx.bold,
    size: pillFontSize,
    color: pillText,
  });
  ctx.y = pillY - 18;
}

/** Encabezado de sección con barra vertical de acento y línea sutil. */
function drawSectionTitle(ctx: DocContext, heading: string) {
  ensureSpace(ctx, 30);
  const barH = 11;
  ctx.page.drawRectangle({ x: MARGIN, y: ctx.y - 1.5, width: 3, height: barH, color: ctx.accent });
  ctx.page.drawText(heading.toUpperCase(), {
    x: MARGIN + 9,
    y: ctx.y,
    font: ctx.bold,
    size: 9.2,
    color: COLORS.navy,
  });
  ctx.page.drawLine({
    start: { x: MARGIN, y: ctx.y - 7 },
    end: { x: PAGE_W - MARGIN, y: ctx.y - 7 },
    thickness: 0.7,
    color: COLORS.line,
  });
  ctx.y -= 20;
}

/** Tabla/cuadrícula de 2 columnas dentro de una tarjeta elegante. */
function drawInfoGrid(ctx: DocContext, rows: Array<[{ label: string; value: string }, { label: string; value: string }?]>) {
  const padX = 14;
  const padY = 10;
  const colGap = 18;
  const colW = (CONTENT_W - padX * 2 - colGap) / 2;

  const measured = rows.map(([left, right]) => {
    const leftW = right ? colW : CONTENT_W - padX * 2;
    const leftLines = wrapText(left.value || '—', ctx.bold, 9, leftW);
    const rightLines = right ? wrapText(right.value || '—', ctx.bold, 9, colW) : [];
    const maxLines = Math.max(leftLines.length, rightLines.length, 1);
    const height = 11 + maxLines * 12 + 8;
    return { left, right, leftLines, rightLines, height };
  });

  const totalH = measured.reduce((sum, r) => sum + r.height, 0) + padY * 2 - 4;
  ensureSpace(ctx, totalH + 10);

  const boxBottom = ctx.y - totalH;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: boxBottom,
    width: CONTENT_W,
    height: totalH,
    color: COLORS.cardBg,
    borderColor: COLORS.line,
    borderWidth: 0.8,
  });
  ctx.page.drawRectangle({ x: MARGIN, y: boxBottom, width: 3, height: totalH, color: ctx.accent });

  let curY = ctx.y - padY;
  measured.forEach((row, index) => {
    // Columna izquierda
    ctx.page.drawText(row.left.label.toUpperCase(), {
      x: MARGIN + padX,
      y: curY - 7,
      font: ctx.bold,
      size: 6.8,
      color: COLORS.muted,
    });
    let ly = curY - 19;
    for (const line of row.leftLines) {
      ctx.page.drawText(line, { x: MARGIN + padX, y: ly, font: ctx.bold, size: 9, color: COLORS.ink });
      ly -= 12;
    }

    // Columna derecha
    if (row.right) {
      const rx = MARGIN + padX + colW + colGap;
      ctx.page.drawText(row.right.label.toUpperCase(), {
        x: rx,
        y: curY - 7,
        font: ctx.bold,
        size: 6.8,
        color: COLORS.muted,
      });
      let ry = curY - 19;
      for (const line of row.rightLines) {
        ctx.page.drawText(line, { x: rx, y: ry, font: ctx.bold, size: 9, color: COLORS.ink });
        ry -= 12;
      }
    }

    curY -= row.height;
    if (index < measured.length - 1) {
      ctx.page.drawLine({
        start: { x: MARGIN + padX, y: curY + 4 },
        end: { x: PAGE_W - MARGIN - padX, y: curY + 4 },
        thickness: 0.5,
        color: COLORS.line,
      });
    }
  });

  ctx.y = boxBottom - 18;
}

/** Párrafos de cuerpo con paginación automática. */
function drawParagraphs(ctx: DocContext, text: string, size = 9.5, lineHeight = 14.5, color: RGB = COLORS.ink) {
  const lines = wrapText(text, ctx.regular, size, CONTENT_W);
  for (const line of lines) {
    if (!line) {
      ctx.y -= lineHeight * 0.55;
      continue;
    }
    ensureSpace(ctx, lineHeight);
    ctx.page.drawText(line, { x: MARGIN, y: ctx.y, font: ctx.regular, size, color });
    ctx.y -= lineHeight;
  }
}

/** Tarjeta de declaración aceptada con ícono de verificación. */
function drawDeclarationCard(ctx: DocContext, text: string) {
  const padX = 12;
  const padY = 9;
  const checkSize = 11;
  const textX = MARGIN + padX + checkSize + 10;
  const textW = CONTENT_W - (padX * 2 + checkSize + 10);
  const lines = wrapText(text, ctx.regular, 8.8, textW);
  const boxH = Math.max(26, lines.length * 13 + padY * 2 - 2);

  ensureSpace(ctx, boxH + 8);
  const boxBottom = ctx.y - boxH;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: boxBottom,
    width: CONTENT_W,
    height: boxH,
    color: COLORS.mintLight,
    borderColor: COLORS.mint,
    borderWidth: 0.8,
  });

  drawCheckBadge(ctx.page, MARGIN + padX, ctx.y - padY - checkSize + 1, checkSize, COLORS.green);

  let ly = ctx.y - padY - 8;
  for (const line of lines) {
    ctx.page.drawText(line, { x: textX, y: ly, font: ctx.regular, size: 8.8, color: COLORS.ink });
    ly -= 13;
  }
  ctx.y = boxBottom - 8;
}

/** Bloque compacto y paginable para el aviso de privacidad. */
function drawPrivacyNotice(ctx: DocContext, version: string, items: string[]) {
  drawSectionTitle(ctx, `Aviso de privacidad aceptado · Versión ${version}`);

  for (const item of items) {
    const bulletIndent = 10;
    const lines = wrapText(item, ctx.regular, 7.8, CONTENT_W - bulletIndent - 8);
    const needed = lines.length * 11.2 + 4;
    ensureSpace(ctx, needed);

    ctx.page.drawCircle({
      x: MARGIN + 4,
      y: ctx.y + 2.5,
      size: 1.6,
      color: COLORS.green,
    });
    for (const line of lines) {
      ctx.page.drawText(line, { x: MARGIN + bulletIndent + 2, y: ctx.y, font: ctx.regular, size: 7.8, color: COLORS.slate });
      ctx.y -= 11.2;
    }
    ctx.y -= 3;
  }
  ctx.y -= 10;
}

/** Tarjeta de firma elegante que nunca se parte a la mitad entre páginas. */
function drawSignatureCard(
  ctx: DocContext,
  signatureImg: PDFImage,
  method: 'drawn' | 'typed',
  authorizerName: string,
  authorizerDocument: string,
  submittedAt: Date
) {
  const fit = signatureImg.scaleToFit(240, 82);
  const cardH = Math.max(158, fit.height + 92);
  ensureSpace(ctx, cardH + 26);

  drawSectionTitle(ctx, 'Firma electrónica de quien autoriza');

  const cardBottom = ctx.y - cardH;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: cardBottom,
    width: CONTENT_W,
    height: cardH,
    color: COLORS.cardBg,
    borderColor: COLORS.line,
    borderWidth: 0.9,
  });

  // Etiqueta del método de firma (arriba a la izquierda y derecha)
  const methodLabel =
    method === 'typed'
      ? 'Firma electrónica escrita · Nombre digitado como manifestación de voluntad'
      : 'Firma manuscrita digitalizada · Trazada por el titular en el dispositivo';
  ctx.page.drawText(methodLabel, {
    x: MARGIN + 14,
    y: ctx.y - 17,
    font: ctx.regular,
    size: 7.8,
    color: COLORS.muted,
  });

  // Recuadro blanco central para la firma
  const padBoxW = CONTENT_W - 28;
  const padBoxH = fit.height + 20;
  const padBoxX = MARGIN + 14;
  const padBoxY = ctx.y - 26 - padBoxH;
  ctx.page.drawRectangle({
    x: padBoxX,
    y: padBoxY,
    width: padBoxW,
    height: padBoxH,
    color: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 0.6,
  });

  ctx.page.drawImage(signatureImg, {
    x: padBoxX + (padBoxW - fit.width) / 2,
    y: padBoxY + (padBoxH - fit.height) / 2,
    width: fit.width,
    height: fit.height,
  });

  // Línea de firma y datos del firmante
  const lineY = padBoxY - 12;
  ctx.page.drawLine({
    start: { x: MARGIN + 90, y: lineY },
    end: { x: PAGE_W - MARGIN - 90, y: lineY },
    thickness: 0.7,
    color: COLORS.muted,
  });

  const signerText = `${authorizerName}  ·  Doc. ${authorizerDocument}`;
  const signerW = ctx.bold.widthOfTextAtSize(signerText, 9);
  ctx.page.drawText(signerText, {
    x: (PAGE_W - signerW) / 2,
    y: lineY - 13,
    font: ctx.bold,
    size: 9,
    color: COLORS.navy,
  });

  const stampText = `Firmado el ${bogota(submittedAt)} (hora de Bogotá)`;
  const stampW = ctx.regular.widthOfTextAtSize(stampText, 7.6);
  ctx.page.drawText(stampText, {
    x: (PAGE_W - stampW) / 2,
    y: lineY - 25,
    font: ctx.regular,
    size: 7.6,
    color: COLORS.muted,
  });

  ctx.y = cardBottom - 18;
}

/** Tarjeta enmarcada para la fotografía adjunta. */
function drawPhotoCard(ctx: DocContext, photoImg: PDFImage) {
  const fit = photoImg.scaleToFit(320, 240);
  const cardH = fit.height + 30;
  ensureSpace(ctx, cardH + 34);

  drawSectionTitle(ctx, 'Fotografía adjunta');

  const cardBottom = ctx.y - cardH;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: cardBottom,
    width: CONTENT_W,
    height: cardH,
    color: COLORS.cardBg,
    borderColor: COLORS.line,
    borderWidth: 0.8,
  });
  ctx.page.drawImage(photoImg, {
    x: MARGIN + (CONTENT_W - fit.width) / 2,
    y: cardBottom + 15,
    width: fit.width,
    height: fit.height,
  });

  ctx.y = cardBottom - 18;
}

/** Pie de página uniforme con numeración "Página X de Y" y nota de integridad SHA-256. */
function drawFooters(ctx: DocContext, note: string) {
  const pages = ctx.pdf.getPages();
  const total = pages.length;
  pages.forEach((page, idx) => {
    const lineY = FOOTER_H - 12;
    page.drawLine({
      start: { x: MARGIN, y: lineY },
      end: { x: PAGE_W - MARGIN, y: lineY },
      thickness: 0.7,
      color: COLORS.line,
    });
    page.drawText(`Referencia: ${ctx.referenceId}`, {
      x: MARGIN,
      y: lineY - 12,
      font: ctx.bold,
      size: 7.2,
      color: COLORS.slate,
    });
    page.drawText(note, {
      x: MARGIN,
      y: lineY - 22,
      font: ctx.regular,
      size: 7,
      color: COLORS.muted,
    });

    const pageLabel = `Página ${idx + 1} de ${total}`;
    const labelW = ctx.bold.widthOfTextAtSize(pageLabel, 7.6);
    page.drawText(pageLabel, {
      x: PAGE_W - MARGIN - labelW,
      y: lineY - 15,
      font: ctx.bold,
      size: 7.6,
      color: COLORS.navy,
    });
  });
}

export async function makePdf(d: PdfData) {
  const ctx = await createDocContext(
    `Consentimiento ${d.id}`,
    d.submittedAt,
    'CONSENTIMIENTO INFORMADO',
    d.id,
    COLORS.green
  );

  drawFirstPageHeader(ctx, 'Documento clínico firmado', d.consentDate);
  drawDocumentHeading(ctx, d.title, d.procedureType, COLORS.mintLight, COLORS.green);

  drawSectionTitle(ctx, 'Datos del consentimiento');
  drawInfoGrid(ctx, [
    [
      { label: 'Paciente', value: d.patientName },
      { label: 'Documento del paciente', value: d.patientDocument },
    ],
    [
      { label: 'Quien autoriza', value: d.authorizerName },
      { label: 'Documento de quien autoriza', value: d.authorizerDocument },
    ],
    [
      { label: 'Parentesco / Calidad', value: d.relationship },
      { label: 'Fecha indicada', value: d.consentDate },
    ],
    [
      { label: 'Fecha y hora de envío (Bogotá)', value: bogota(d.submittedAt) },
      ...(d.ip ? [{ label: 'Origen de la conexión (IP)', value: d.ip }] : []),
    ] as [{ label: string; value: string }, { label: string; value: string }?],
  ]);

  drawSectionTitle(ctx, 'Información del procedimiento');
  drawParagraphs(ctx, d.body, 9.4, 14.5, COLORS.ink);
  ctx.y -= 14;

  drawSectionTitle(ctx, 'Declaraciones aceptadas');
  drawDeclarationCard(ctx, clinicalConsentLabel);
  drawDeclarationCard(ctx, dataAuthorizationLabel);
  ctx.y -= 8;

  drawPrivacyNotice(ctx, d.policyVersion, privacyNotice());

  const signature =
    d.signature.type === 'image/png'
      ? await ctx.pdf.embedPng(d.signature.bytes)
      : await ctx.pdf.embedJpg(d.signature.bytes);
  drawSignatureCard(ctx, signature, d.signatureMethod, d.authorizerName, d.authorizerDocument, d.submittedAt);

  if (d.photo) {
    const photo =
      d.photo.type === 'image/png'
        ? await ctx.pdf.embedPng(d.photo.bytes)
        : await ctx.pdf.embedJpg(d.photo.bytes);
    drawPhotoCard(ctx, photo);
  }

  drawFooters(ctx, 'Integridad verificable mediante el resumen criptográfico SHA-256 registrado por la clínica.');
  return new Uint8Array(await ctx.pdf.save());
}

/** Constancia de revocatoria: el consentimiento original se conserva, no se borra. */
export async function makeRevocationPdf(d: RevocationData) {
  const ctx = await createDocContext(
    `Revocatoria ${d.id}`,
    d.revokedAt,
    'CONSTANCIA DE REVOCATORIA',
    d.id,
    COLORS.danger
  );

  drawFirstPageHeader(ctx, 'Registro de revocatoria', bogota(d.revokedAt));
  drawDocumentHeading(ctx, d.title, d.procedureType, COLORS.dangerBg, COLORS.danger);

  drawSectionTitle(ctx, 'Datos del registro revocado');
  drawInfoGrid(ctx, [
    [
      { label: 'Paciente', value: d.patientName },
      { label: 'Documento del paciente', value: d.patientDocument },
    ],
    [
      { label: 'Consentimiento otorgado el', value: `${bogota(d.submittedAt)} (Bogotá)` },
      { label: 'Revocado el', value: `${bogota(d.revokedAt)} (Bogotá)` },
    ],
    [
      { label: 'Registrado por', value: d.revokedBy },
      ...(d.originalSha256 ? [{ label: 'SHA-256 del original', value: d.originalSha256 }] : []),
    ] as [{ label: string; value: string }, { label: string; value: string }?],
  ]);

  drawSectionTitle(ctx, 'Motivo registrado');
  const reasonLines = wrapText(d.reason, ctx.regular, 9.5, CONTENT_W - 28);
  const reasonBoxH = Math.max(42, reasonLines.length * 14.5 + 22);
  ensureSpace(ctx, reasonBoxH + 14);
  const reasonBottom = ctx.y - reasonBoxH;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: reasonBottom,
    width: CONTENT_W,
    height: reasonBoxH,
    color: COLORS.dangerBg,
    borderColor: COLORS.dangerLine,
    borderWidth: 0.8,
  });
  ctx.page.drawRectangle({ x: MARGIN, y: reasonBottom, width: 3, height: reasonBoxH, color: COLORS.danger });
  let ry = ctx.y - 16;
  for (const line of reasonLines) {
    ctx.page.drawText(line, { x: MARGIN + 14, y: ry, font: ctx.regular, size: 9.5, color: COLORS.ink });
    ry -= 14.5;
  }
  ctx.y = reasonBottom - 18;

  drawSectionTitle(ctx, 'Conservación documental');
  drawParagraphs(
    ctx,
    'El consentimiento original se conserva sin alteración como parte de la historia clínica. Esta constancia deja registro oficial de que el titular retiró su autorización a partir de la fecha indicada.',
    9.2,
    14,
    COLORS.slate
  );

  drawFooters(ctx, 'Constancia emitida como anexo de la historia clínica; el documento original permanece íntegro.');
  return new Uint8Array(await ctx.pdf.save());
}
