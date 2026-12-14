/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KK2: APACA Parenting Style Inventory (APSI)
   Versi 2.0 (Deep Diagnostic Engine: Hibrida, Gap Baumrind & 4-Dimensi Utuh)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KK2_Scoring = {
  CATEGORIES: ["Otoritatif", "Otoriter", "Permisif", "Pengabaian"],

  /**
   * Menghitung Skor Mentah (RS), T-Score, Norma, Profil Hibrida,
   * Analisis Gap Sumbu Baumrind, Validitas Profil Respons, dan Clinical Impression.
   * @param {object} answers - Objek jawaban { questionId: value (1..4) }
   * @param {object} soalData - Master data dari soal.json (KK2)
   * @param {object} rubrikData - Master kontrak data dari rubrik.json v2.0 (KK2)
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = (answers && typeof answers === "object") ? answers : {};
    const safeRubrik = (rubrikData && typeof rubrikData === "object") ? rubrikData : {};

    const rawScores = {
      "Otoritatif": 0,
      "Otoriter": 0,
      "Permisif": 0,
      "Pengabaian": 0
    };

    const itemCounts = {
      "Otoritatif": 0,
      "Otoriter": 0,
      "Permisif": 0,
      "Pengabaian": 0
    };

    // 1. Invariance Response Check (Validitas Pengerjaan Straight-Lining)
    const answerValues = Object.values(safeAnswers)
      .map(v => Number(v))
      .filter(v => !isNaN(v) && v >= 1 && v <= 4);

    const uniqueAnswers = new Set(answerValues);
    if (answerValues.length >= 40 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid Response (Jawaban terdeteksi seragam pada seluruh item sehingga profil psikometri tidak dapat diinterpretasikan secara akurat)."
      };
    }

    // 2. Kalkulasi Skor Mentah (RS) dengan Pembobotan Favorable & Unfavorable
    //    Aman terhadap jawaban kosong agar item Unfavorable tidak otomatis terbalik jadi skor maksimal (4)
    let unansweredCount = 0;

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        if (rawScores[q.kategori] === undefined) return;
        itemCounts[q.kategori] += 1;

        const parsedVal = Number(safeAnswers[q.id]);
        const isValidAns = !isNaN(parsedVal) && parsedVal >= 1 && parsedVal <= 4;

        let finalItemScore;
        if (!isValidAns) {
          unansweredCount += 1;
          finalItemScore = 2; // Fallback netral-rendah tanpa pembalikan ekstrem
        } else if (q.type === "Unfavorable") {
          // Item Unfavorable: STS(1)=4, TS(2)=3, S(3)=2, SS(4)=1
          finalItemScore = 5 - parsedVal;
        } else {
          finalItemScore = parsedVal;
        }

        rawScores[q.kategori] += finalItemScore;
      });
    }

    // 3. Konversi RS ke T-Score, Persentase Dominansi, Kategori Norma & Level Kunci
    const tScores = {};
    const categories = {};
    const percentages = {};
    const levelKeys = {};
    const maxScores = {};

    this.CATEGORIES.forEach(kategori => {
      const rs = rawScores[kategori];
      const count = itemCounts[kategori] > 0 ? itemCounts[kategori] : 10;
      const minRS = count * 1;
      const maxRS = count * 4;
      maxScores[kategori] = maxRS;

      // Formulasi T-Score Standar KK2 (Mean RS = 25, SD RS = 5 untuk 10 item per skala)
      const meanRS = count * 2.5;
      const sdRS = count * 0.5;
      const tScore = Math.round(50 + 10 * ((rs - meanRS) / sdRS));
      tScores[kategori] = tScore;

      // Persentase Dominansi (di-clamp aman pada rentang 0 - 100%)
      const rawPct = maxRS > minRS ? ((rs - minRS) / (maxRS - minRS)) * 100 : 0;
      const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
      percentages[kategori] = pct;

      // Matriks Kategori Norma T-Score KK2 (5 Jenjang)
      let katNorma = "Sangat Rendah";
      if (tScore >= 65) {
        katNorma = "Sangat Dominan";
      } else if (tScore >= 55) {
        katNorma = "Dominan";
      } else if (tScore >= 45) {
        katNorma = "Sedang";
      } else if (tScore >= 35) {
        katNorma = "Rendah";
      }
      categories[kategori] = katNorma;

      // Kunci pemetaan ke rubrik_deskripsi[kat].interpretasi_t_score
      if (tScore >= 55) {
        levelKeys[kategori] = "tinggi";
      } else if (tScore >= 45) {
        levelKeys[kategori] = "sedang";
      } else {
        levelKeys[kategori] = "rendah";
      }
    });

    // 4. Pemeringkatan 4 Tipologi (Deteksi Dominan, Sekunder, dan Skor Seri)
    const ranking = this.CATEGORIES.map((kategori, idx) => ({
      key: kategori,
      rs: rawScores[kategori],
      maxRS: maxScores[kategori],
      ts: tScores[kategori],
      percentage: percentages[kategori],
      category: categories[kategori],
      levelKey: levelKeys[kategori],
      order: idx
    })).sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.rs !== a.rs) return b.rs - a.rs;
      return a.order - b.order;
    });

    const primary = ranking[0];
    const secondary = ranking[1];
    const lowest = ranking[ranking.length - 1];

    const dominantCategory = primary.key;
    const secondaryCategory = secondary.key;
    const gapPrimarySecondary = primary.ts - secondary.ts;
    const isTiedTop = gapPrimarySecondary === 0;

    // Deteksi apakah gaya sekunder cukup signifikan untuk membentuk Profil Hibrida
    const isHybrid = gapPrimarySecondary <= 6 || (secondary.ts >= 55 && gapPrimarySecondary <= 10);
    const hybridKey = isHybrid
      ? `${dominantCategory}_${secondaryCategory}`
      : `Murni_${dominantCategory}`;

    // 5. Deteksi Validitas Profil Respons & Indeks Konsistensi Pengasuhan
    const isParadoxOtoriterPermisif = tScores["Otoriter"] >= 55 && tScores["Permisif"] >= 55;
    const isParadoxOtoritatifPengabaian = tScores["Otoritatif"] >= 55 && tScores["Pengabaian"] >= 55;
    const isParadox = isParadoxOtoriterPermisif || isParadoxOtoritatifPengabaian;

    let paradoxPair = null;
    if (isParadoxOtoriterPermisif) {
      paradoxPair = "Otoriter & Permisif";
    } else if (isParadoxOtoritatifPengabaian) {
      paradoxPair = "Otoritatif & Pengabaian";
    }

    let profileStatusKey = "terdiferensiasi_jelas";
    let consistencyLabel = "Tinggi (Stabil & Terprediksi)";
    let consistencyLevel = "success";

    if (isParadox) {
      profileStatusKey = "fluktuatif_paradoks";
      consistencyLabel = "Rendah (Fluktuatif / Mood-Based)";
      consistencyLevel = "danger";
    } else if (primary.ts < 55 && (primary.ts - lowest.ts) <= 10) {
      profileStatusKey = "profil_transisi";
      consistencyLabel = "Moderat (Situasional / Transisi)";
      consistencyLevel = "warning";
    } else if (gapPrimarySecondary <= 4) {
      profileStatusKey = "profil_seimbang";
      consistencyLabel = "Cukup Konsisten (Mode Hibrida)";
      consistencyLevel = "info";
    }

    const statusProfilMap = safeRubrik.status_profil_respons || {};
    const profileStatusData = statusProfilMap[profileStatusKey] || {
      label: "Profil Terbaca",
      badge_type: consistencyLevel,
      narasi: "-"
    };

    // 6. Kalkulasi Sumbu Dimensi Matriks Baumrind & Gap Analysis
    //    Tuntutan (Demandingness) = Rata-rata T-Score (Otoritatif + Otoriter) / 2
    //    Responsivitas (Responsiveness) = Rata-rata T-Score (Otoritatif + Permisif) / 2
    const demandingness = Math.round((tScores["Otoritatif"] + tScores["Otoriter"]) / 2);
    const responsiveness = Math.round((tScores["Otoritatif"] + tScores["Permisif"]) / 2);
    const axisGap = responsiveness - demandingness; // Positif = lebih hangat; Negatif = lebih kontrol
    const absAxisGap = Math.abs(axisGap);

    let dominantAxis = "Seimbang (Tuntutan ≈ Responsivitas)";
    if (absAxisGap > 4) {
      dominantAxis = axisGap > 0
        ? `Surplus Responsivitas (+${absAxisGap} poin)`
        : `Surplus Tuntutan (+${absAxisGap} poin)`;
    }

    let quadrantKey = "transisi_moderat";
    if (demandingness >= 52 && responsiveness >= 52 && absAxisGap <= 6) {
      quadrantKey = "zona_optimal";
    } else if (demandingness < 46 && responsiveness < 46) {
      quadrantKey = "defisit_ganda";
    } else if (axisGap > 6 || (responsiveness >= 52 && demandingness < 52)) {
      quadrantKey = "surplus_kehangatan";
    } else if (axisGap < -6 || (demandingness >= 52 && responsiveness < 52)) {
      quadrantKey = "surplus_kontrol";
    }

    const kuadranMap = safeRubrik.kuadran_baumrind || {};
    const quadrantData = kuadranMap[quadrantKey] || {
      label: "Zona Moderat",
      status_singkat: "-",
      analisis: "-",
      fokus_kalibrasi: "-"
    };

    // 7. Ekstraksi Narasi Utama, Profil Hibrida & Bedah 4 Dimensi Utuh
    const rubrikSource = safeRubrik.rubrik_deskripsi || {};
    const narrative = rubrikSource[dominantCategory] || {};

    const hibridaMap = safeRubrik.profil_hibrida || {};
    const hybridData = hibridaMap[hybridKey] || hibridaMap[`Murni_${dominantCategory}`] || {
      label: `Profil ${dominantCategory}`,
      dinamika: "-",
      pemicu_pergeseran: "-",
      strategi_penyeimbang: "-"
    };

    // Susun tableRows (kompatibel v1.0 + tambahan metadata v2.0) & dimensionBreakdown (4 dimensi utuh)
    const tableRows = [];
    const dimensionBreakdown = [];

    this.CATEGORIES.forEach(kategori => {
      const rs = rawScores[kategori];
      const maxRS = maxScores[kategori];
      const ts = tScores[kategori];
      const pct = percentages[kategori];
      const katNorma = categories[kategori];
      const lvl = levelKeys[kategori];

      const isDom = kategori === dominantCategory;
      const isSec = isHybrid && kategori === secondaryCategory;

      let statusBadge = "-";
      let statusType = "neutral";
      if (isDom && isTiedTop) {
        statusBadge = "SEIMBANG UTAMA";
        statusType = "primary";
      } else if (isDom) {
        statusBadge = "DOMINAN";
        statusType = "primary";
      } else if (isSec && isTiedTop) {
        statusBadge = "SEIMBANG UTAMA";
        statusType = "secondary";
      } else if (isSec) {
        statusBadge = "SEKUNDER";
        statusType = "secondary";
      }

      // Klasifikasi peran klinis tiap dimensi (Kekuatan / Faktor Protektif / Area Perhatian)
      const roleMeta = this._getDimensionRoleTag(kategori, lvl);
      const dimRubrik = rubrikSource[kategori] || {};
      const interpretasiObj = dimRubrik.interpretasi_t_score || {};

      tableRows.push({
        label: kategori,
        categoryKey: kategori,
        rs: rs,
        maxRS: maxRS,
        ts: ts,
        percentage: pct,
        category: katNorma,
        levelKey: lvl,
        isDominant: isDom,
        isSecondary: isSec,
        isTiedTop: isTiedTop && (isDom || isSec),
        statusBadge: statusBadge,
        statusType: statusType
      });

      dimensionBreakdown.push({
        key: kategori,
        judul: dimRubrik.judul || kategori,
        arketipe: dimRubrik.arketipe || "-",
        rs: rs,
        maxRS: maxRS,
        ts: ts,
        percentage: pct,
        category: katNorma,
        levelKey: lvl,
        statusBadge: statusBadge,
        statusType: statusType,
        roleTag: roleMeta.label,
        roleColor: roleMeta.color,
        interpretasi: interpretasiObj[lvl] || "-"
      });
    });

    // 8. Bangun Ringkasan Eksekutif & Clinical Impression Otomatis (Personal sesuai kombinasi skor)
    const protectiveFactors = dimensionBreakdown.filter(
      d => (d.key === "Otoriter" || d.key === "Permisif" || d.key === "Pengabaian") && d.levelKey === "rendah"
    );

    const clinicalImpression = this._buildClinicalImpression({
      primary,
      secondary,
      isTiedTop,
      isHybrid,
      hybridData,
      narrative,
      demandingness,
      responsiveness,
      axisGap,
      quadrantData,
      isParadox,
      paradoxPair,
      protectiveFactors
    });

    const executiveSnapshot = {
      dominantTitle: dominantCategory,
      dominantArchetype: narrative.arketipe || dominantCategory,
      dominantTScore: primary.ts,
      dominantNorma: primary.category,
      tagline: narrative.tagline || "",
      secondaryTitle: isHybrid ? secondaryCategory : "Profil Murni",
      secondarySubtext: isHybrid
        ? `T-${secondary.ts} (${isTiedTop ? "Skor Seri" : `Selisih ${gapPrimarySecondary} poin`})`
        : `Dominansi tunggal (${secondaryCategory} T-${secondary.ts})`,
      baumrindLabel: quadrantData.label,
      baumrindSubtext: `Tuntutan T-${demandingness} vs Responsivitas T-${responsiveness}`,
      consistencyLabel: consistencyLabel,
      consistencyLevel: consistencyLevel,
      profileStatusLabel: profileStatusData.label,
      clinicalImpression: clinicalImpression
    };

    // 9. Metadata Lembaga & Psikolog PJ (Prioritas dari rubrik.json v2.0)
    const meta = {
      kode_tes: safeRubrik.kode_tes || "KK2",
      nama_resmi: safeRubrik.nama_resmi || "APACA Parenting Style Inventory (APSI)",
      versi: safeRubrik.versi || "Versi 2.0 / 2026",
      psikolog_pj: safeRubrik.psikolog_pj || "Tim Asesmen APACA",
      sipp: safeRubrik.sipp || "-",
      unansweredCount: unansweredCount
    };

    return {
      isInvalid: false,
      meta: meta,

      // Properti Inti (Kompatibel Penuh dengan v1.0)
      rawScores: rawScores,
      tScores: tScores,
      percentages: percentages,
      categories: categories,
      dominantCategory: dominantCategory,
      dominantKey: dominantCategory,
      tableRows: tableRows,
      narrative: narrative,
      baumrindAxes: {
        demandingness: demandingness,
        responsiveness: responsiveness
      },

      // Properti Diagnostik Mendalam v2.0
      ranking: ranking,
      secondaryCategory: secondaryCategory,
      secondaryKey: secondaryCategory,
      gapPrimarySecondary: gapPrimarySecondary,
      isTiedTop: isTiedTop,
      isHybrid: isHybrid,
      hybridAnalysis: {
        key: hybridKey,
        isHybrid: isHybrid,
        primaryKey: dominantCategory,
        secondaryKey: secondaryCategory,
        gap: gapPrimarySecondary,
        ...hybridData
      },
      profileStatus: {
        key: profileStatusKey,
        isParadox: isParadox,
        paradoxPair: paradoxPair,
        consistencyLabel: consistencyLabel,
        consistencyLevel: consistencyLevel,
        ...profileStatusData
      },
      baumrindAnalysis: {
        demandingness: demandingness,
        responsiveness: responsiveness,
        gap: axisGap,
        absGap: absAxisGap,
        dominantAxis: dominantAxis,
        quadrantKey: quadrantKey,
        ...quadrantData
      },
      dimensionBreakdown: dimensionBreakdown,
      protectiveFactors: protectiveFactors,
      executiveSnapshot: executiveSnapshot,
      panduanTScore: safeRubrik.panduan_t_score || { ringkasan: "", rentang: [] },
      catatanEtikaKlinis: safeRubrik.catatan_etika_klinis || { disclaimer: "", indikasi_konseling: "", kerahasiaan: "" }
    };
  },

  /**
   * Helper internal: menentukan label peran klinis pada bedah 4 dimensi
   */
  _getDimensionRoleTag(kategori, levelKey) {
    if (kategori === "Otoritatif") {
      if (levelKey === "tinggi") return { label: "Kekuatan Utama", color: "success" };
      if (levelKey === "sedang") return { label: "Modal Berkembang", color: "info" };
      return { label: "Area Pengembangan Prioritas", color: "warning" };
    }
    // Untuk dimensi Otoriter, Permisif, Pengabaian
    if (levelKey === "rendah") return { label: "Faktor Protektif Positif", color: "success" };
    if (levelKey === "sedang") return { label: "Kecenderungan Situasional", color: "warning" };
    return { label: "Area Perlu Kalibrasi", color: "danger" };
  },

  /**
   * Helper internal: merakit paragraf Clinical Impression personal ala psikolog
   */
  _buildClinicalImpression(ctx) {
    const parts = [];

    // Kalimat 1: Potret Utama & Hibrida
    const arketipeText = ctx.narrative.arketipe ? ` ("${ctx.narrative.arketipe}")` : "";
    if (ctx.isTiedTop) {
      parts.push(
        `Profil psikometri Anda memperlihatkan keseimbangan ketat antara gaya ${ctx.primary.key} (T-${ctx.primary.ts}) dan ${ctx.secondary.key} (T-${ctx.secondary.ts}), sehingga keduanya beroperasi hampir sama kuat dalam keseharian pengasuhan Anda.`
      );
    } else if (ctx.isHybrid) {
      parts.push(
        `Secara keseluruhan, gaya pengasuhan utama Anda berpusat pada pola ${ctx.primary.key}${arketipeText} pada kategori ${ctx.primary.category} (T-${ctx.primary.ts}), dengan bayangan kecenderungan sekunder ${ctx.secondary.key} (T-${ctx.secondary.ts}) yang mudah mengambil alih peran pada situasi penuh tekanan.`
      );
    } else {
      parts.push(
        `Profil psikometri Anda menunjukkan kecenderungan yang sangat jelas dan terfokus pada pola asuh ${ctx.primary.key}${arketipeText} dengan skor T-${ctx.primary.ts} (${ctx.primary.category}), menandakan struktur pengasuhan yang relatif stabil dan mudah dikenali oleh anak.`
      );
    }

    // Kalimat 2: Sumbu Baumrind
    parts.push(
      `Pada peta dua sumbu Baumrind, kombinasi Tuntutan (T-${ctx.demandingness}) dan Responsivitas (T-${ctx.responsiveness}) menempatkan Anda pada "${ctx.quadrantData.label}".`
    );

    // Kalimat 3: Temuan Paradoks atau Faktor Protektif
    if (ctx.isParadox && ctx.paradoxPair) {
      parts.push(
        `Temuan klinis penting yang perlu segera diperhatikan adalah munculnya skor tinggi bersamaan pada dua kutub berlawanan (${ctx.paradoxPair}), yang mengindikasikan pola pengasuhan fluktuatif berbasis suasana hati sehingga menyelaraskan aturan menjadi prioritas utama.`
      );
    } else if (ctx.protectiveFactors && ctx.protectiveFactors.length > 0) {
      const namaProtektif = ctx.protectiveFactors.map(f => `${f.key} (T-${f.ts})`).join(" dan ");
      parts.push(
        `Sebagai modal positif, rendahnya skor pada dimensi ${namaProtektif} menjadi faktor protektif berharga yang melindungi kualitas relasi jangka panjang Anda dengan anak.`
      );
    }

    return parts.join(" ");
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * (Mempertahankan skema kolom lama agar integrasi Spreadsheet tetap aman)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    const standardScoreStr = Object.entries(evaluationResult.tScores)
      .map(([kat, val]) => `T-${kat}: ${val}`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    // Ringkasan kategori hasil untuk rekap Spreadsheet (menambahkan info sekunder jika hibrida)
    const baseKategori = `${evaluationResult.categories[evaluationResult.dominantCategory]} ${evaluationResult.dominantCategory}`;
    const kategoriHasilStr = evaluationResult.isHybrid
      ? `${baseKategori} (Hibrida: ${evaluationResult.secondaryCategory})`
      : baseKategori;

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KK2",
      skor_mentah: skorMentahStr,
      standard_score: standardScoreStr,
      kategori_hasil: kategoriHasilStr,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data pengerjaan KK2 v2.0 berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error KK2:", error);
    }
  }
};
