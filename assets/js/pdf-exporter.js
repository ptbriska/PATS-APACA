/* ==========================================================================
   PATS PORTAL - PDF EXPORTER (ULTIMATE STABLE v2.2 - GENERAL & NULL-SAFE)
   100% Kompatibel untuk seluruh modul tes di PATS Portal (v1 & v2.0)
   ========================================================================== */

const GAS_PDF_DRIVE_URL = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const PATS_PDF = {
  _loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  },

  async ensureDependencies() {
    await this._loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js");
  },

  generateStandardFileName(user) {
    const safeUser = (user && typeof user === "object") ? user : {};
    const rawKode = safeUser.kode_modul || safeUser.kode_akses || safeUser.kode_kegiatan || "TES";
    const rawNama = safeUser.nama_lengkap || safeUser.nama || "Siswa";
    const rawInstansi = safeUser.asal_instansi || safeUser.sekolah || "Instansi";
    const cleanStr = (str) => String(str || "")
      .replace(/[^a-zA-Z0-9]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "") || "DATA";
    const now = new Date();
    const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    return `${cleanStr(rawKode)}_${cleanStr(rawNama)}_${cleanStr(rawInstansi)}_${timestamp}.pdf`;
  },

  exportToPDF() {
    window.print();
  },

  async autoArchiveToDrive(elementId = "report-paper") {
    let canvasReplacements = [];

    try {
      const element = document.getElementById(elementId);
      if (!element) return;

      // Lewati jika laporan menampilkan kotak status invalid (hanya berlaku bila elemen ada)
      const invalidBox = document.getElementById("invalid-state-box");
      if (invalidBox && getComputedStyle(invalidBox).display !== "none") {
        console.log("[DRIVE ARCHIVE]: Dilewati karena laporan berstatus tidak valid.");
        return;
      }

      // Ambil sesi peserta secara null-safe:
      // - Jika auth.js aktif tapi user belum login (null), lewati agar tidak crash/upload kosong.
      // - Jika halaman tes tidak memakai auth.js, tetap jalan dengan objek fallback {} seperti versi awal.
      let user = {};
      if (typeof PATS_AUTH !== "undefined" && typeof PATS_AUTH.getSession === "function") {
        const rawSession = PATS_AUTH.getSession();
        if (!rawSession || typeof rawSession !== "object") {
          console.log("[DRIVE ARCHIVE]: Dilewati (tidak ada sesi peserta aktif).");
          return;
        }
        user = rawSession;
      }

      // Kunci anti-duplikat unik per path halaman tes + kode akses
      // Aman untuk 1 peserta yang mengerjakan banyak modul tes berbeda dalam 1 sesi login
      const pagePath = window.location.pathname || "report";
      const accessKey = user.kode_akses || user.kode_kegiatan || "SESS";
      const archiveFlagKey = `pats_pdf_drive_archived_${pagePath}_${accessKey}`;

      if (sessionStorage.getItem(archiveFlagKey) === "true") {
        console.log("[DRIVE ARCHIVE]: PDF untuk modul & sesi ini sudah diarsipkan (skip duplikat).");
        return;
      }

      await this.ensureDependencies();
      console.log("[DRIVE ARCHIVE]: Memulai pembuatan PDF...");

      const fileName = this.generateStandardFileName(user);
      window.scrollTo(0, 0);

      // 1. Ubah Chart Canvas menjadi Gambar PNG
      const originalCanvases = Array.from(element.querySelectorAll("canvas"));
      canvasReplacements = originalCanvases
        .filter(canvas => canvas.width > 0 && canvas.height > 0)
        .map(canvas => {
          const img = document.createElement("img");
          img.src = canvas.toDataURL("image/png", 1.0);
          img.style.width = canvas.style.width || (canvas.offsetWidth + "px");
          img.style.height = canvas.style.height || (canvas.offsetHeight + "px");
          img.style.maxWidth = "100%";
          img.style.display = "block";
          canvas.parentNode.replaceChild(img, canvas);
          return { canvas, img };
        });

      // 2. Setting html2pdf dengan Anti-Slice Grouping
      const opt = {
        margin:      [10, 10, 10, 10],
        filename:    fileName,
        image:       { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          scrollY: 0,
          onclone: (clonedDoc) => {
            const target = clonedDoc.getElementById(elementId);
            if (target) {
              // A. Kunci kontainer utama
              target.style.setProperty('width', '794px', 'important');
              target.style.setProperty('max-width', '794px', 'important');
              target.style.setProperty('margin', '0', 'important');
              target.style.setProperty('padding', '20px', 'important');
              target.style.setProperty('box-sizing', 'border-box', 'important');

              // B. Kompresi Tabel (identik dengan versi stabil sebelumnya)
              const tables = target.querySelectorAll('table');
              tables.forEach(t => {
                t.style.setProperty('width', '100%', 'important');
                t.style.setProperty('max-width', '100%', 'important');
                t.style.setProperty('table-layout', 'fixed', 'important');
                t.style.setProperty('box-sizing', 'border-box', 'important');

                const parent = t.parentElement;
                if (parent) {
                  parent.style.setProperty('width', '100%', 'important');
                  parent.style.setProperty('max-width', '100%', 'important');
                  parent.style.setProperty('overflow', 'hidden', 'important');
                  parent.style.setProperty('box-sizing', 'border-box', 'important');
                }
              });

              const cells = target.querySelectorAll('th, td');
              cells.forEach(c => {
                c.style.removeProperty('width');
                c.style.removeProperty('min-width');
                c.removeAttribute('width');

                c.style.setProperty('padding', '4px 2px', 'important');
                c.style.setProperty('font-size', '9px', 'important');
                c.style.setProperty('word-wrap', 'break-word', 'important');
                c.style.setProperty('overflow-wrap', 'anywhere', 'important');
                c.style.setProperty('word-break', 'break-word', 'important');
                c.style.setProperty('white-space', 'normal', 'important');
                c.style.setProperty('box-sizing', 'border-box', 'important');
              });

              // C. JURUS ANTI-SLICE: Ikat Judul dengan Kontennya (mendukung template v1 & v2.0)
              const titles = target.querySelectorAll('.report-section-title, .section-header-bar');
              titles.forEach(title => {
                const content = title.nextElementSibling;
                if (content && content.tagName !== 'TABLE' && !content.querySelector('table')) {
                  const wrapper = clonedDoc.createElement('div');
                  wrapper.className = 'anti-slice-group';
                  title.parentNode.insertBefore(wrapper, title);
                  wrapper.appendChild(title);
                  wrapper.appendChild(content);
                }
              });
            }
          }
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: {
          mode: ['css', 'legacy'],
          avoid: [
            'tr',
            '.chart-box',
            '.sign-box',
            '.anti-slice-group',
            '.validity-panel',
            '.hero-score-card',
            '.critical-alert-box',
            '.executive-memo-box',
            '.archetype-hero',
            '.duality-grid',
            '.spread-card',
            '.charts-grid',
            '.dim-card',
            '.ucurve-card',
            '.roadmap-intro-box',
            '.roadmap-stage',
            '.parent-header-card',
            '.dos-donts-grid',
            '.counselor-card',
            '.clinical-notes-box',
            '.signoff-footer'
          ]
        }
      };

      // 3. Render ke PDF
      const pdfBase64Uri = await html2pdf().set(opt).from(element).outputPdf('datauristring');
      const cleanBase64 = pdfBase64Uri.split(',')[1];

      // 4. Kirim data ke Drive
      await fetch(GAS_PDF_DRIVE_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "save_pdf_to_drive",
          kode_akses: user.kode_akses || user.kode_kegiatan || "TES",
          nama_lengkap: user.nama_lengkap || user.nama || "Siswa",
          filename: fileName,
          pdf_base64: cleanBase64
        })
      });

      sessionStorage.setItem(archiveFlagKey, "true");
      sessionStorage.setItem("pats_pdf_drive_archived", "true");
      console.log(`[DRIVE ARCHIVE SUCCESS]: File ${fileName} tersimpan utuh.`);

    } catch (error) {
      console.error("[DRIVE ARCHIVE ERROR]:", error);
    } finally {
      // Pastikan seluruh grafik canvas selalu dikembalikan meski terjadi error
      canvasReplacements.forEach(({ canvas, img }) => {
        if (img.parentNode) {
          img.parentNode.replaceChild(canvas, img);
        }
      });
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    PATS_PDF.autoArchiveToDrive("report-paper");
  }, 3000);
});
