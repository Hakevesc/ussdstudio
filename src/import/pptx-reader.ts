/**
 * import/pptx-reader.ts
 * Pulls the parts of a PowerPoint deck the journey importer needs: per slide,
 * its text boxes (with position and line breaks) and its pictures (the phone
 * mock-ups screens are drawn on). Runs in the browser: JSZip + DOMParser.
 */
import JSZip from "jszip";
import type { Rect, SlideData, SlideText } from "./pptx-journey";

const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";

function parse(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml");
}

/** A shape's box from its own a:xfrm, or null for a placeholder that inherits one. */
function rectOf(el: Element): Rect | null {
  const xfrm = el.getElementsByTagNameNS(A, "xfrm")[0];
  const off = xfrm?.getElementsByTagNameNS(A, "off")[0];
  const ext = xfrm?.getElementsByTagNameNS(A, "ext")[0];
  if (!off || !ext) return null;
  return {
    x: Number(off.getAttribute("x")),
    y: Number(off.getAttribute("y")),
    w: Number(ext.getAttribute("cx")),
    h: Number(ext.getAttribute("cy")),
  };
}

/** Text with paragraphs and soft line breaks (a:br) both turned into "\n". */
function textOf(txBody: Element): string {
  const paras: string[] = [];
  for (const p of Array.from(txBody.getElementsByTagNameNS(A, "p"))) {
    let s = "";
    for (const child of Array.from(p.children)) {
      if (child.localName === "br") s += "\n";
      else if (child.localName === "r" || child.localName === "fld") {
        s += child.getElementsByTagNameNS(A, "t")[0]?.textContent ?? "";
      }
    }
    paras.push(s);
  }
  return paras.join("\n");
}

function readSlide(doc: Document): SlideData {
  const texts: SlideText[] = [];
  const pictures: Rect[] = [];

  for (const sp of Array.from(doc.getElementsByTagNameNS(P, "sp"))) {
    const txBody = sp.getElementsByTagNameNS(P, "txBody")[0];
    if (!txBody) continue;
    const text = textOf(txBody);
    if (!text.trim()) continue;
    const ph = sp.getElementsByTagNameNS(P, "ph")[0];
    const phType = ph ? ph.getAttribute("type") ?? "body" : undefined;
    texts.push({ text, rect: rectOf(sp), placeholder: phType });
  }
  for (const pic of Array.from(doc.getElementsByTagNameNS(P, "pic"))) {
    const r = rectOf(pic);
    if (r) pictures.push(r);
  }
  // Tables carry overview text, not screens; they only mark the slide as notes.
  const hasTable = doc.getElementsByTagNameNS(A, "tbl").length > 0;
  return { texts, pictures, hasTable };
}

/** Slides in presentation order (sldIdLst), not file-name order. */
export async function readPptxSlides(file: Blob): Promise<SlideData[]> {
  const zip = await JSZip.loadAsync(file);
  const read = async (path: string) => {
    const f = zip.file(path);
    if (!f) throw new Error("Not a PowerPoint (.pptx) file: missing " + path);
    return parse(await f.async("text"));
  };

  const pres = await read("ppt/presentation.xml");
  const rels = await read("ppt/_rels/presentation.xml.rels");
  const targetById = new Map<string, string>();
  for (const rel of Array.from(rels.getElementsByTagNameNS(PKG_REL, "Relationship"))) {
    targetById.set(rel.getAttribute("Id") ?? "", rel.getAttribute("Target") ?? "");
  }

  const slides: SlideData[] = [];
  for (const sld of Array.from(pres.getElementsByTagNameNS(P, "sldId"))) {
    const target = targetById.get(sld.getAttributeNS(R, "id") ?? "");
    if (!target) continue;
    const path = "ppt/" + target.replace(/^\/?ppt\//, "").replace(/^\.\//, "");
    slides.push(readSlide(await read(path)));
  }
  return slides;
}
