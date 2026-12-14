/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KK1: APACA Teaching Style Inventory (ATSI)
   Modul Penilaian Psikometri Mendalam & Automated Rekap System (v2.0)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KK1_DIMENSIONS = [
  "Pakar",
  "Otoritas Formal",
  "Model Personal",
  "Fasilitator",
  "Delegator"
];

const KK1_Scoring = {
  /**
   * Menghitung Skor Mentah (RS), T-Score, Ranking 1-5, Profil Kombinasi,
   * Spektrum Orientasi Kelas, Diferensiasi Profil, dan Ekstraksi Narasi Lengkap
   * @param {object} answers - Objek jawaban { questionId: value }
   * @param {object} soalData - Master data dari soal.json (KK1)
   * @param {object} rubrikData - Data deskripsi dari rubrik.json (KK1 v2.0)
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const rawScores = {
      "Pakar": 0,
      "Otoritas Formal": 0,
      "Model Personal": 0,
      "Fasilitator": 0,
      "Delegator": 0
    };

    // 1. Invariance Response Check (Validitas Pengerjaan 50 item)
    const answerValues = Object.values(safeAnswers);
    const uniqueAnswers = new Set(answerValues);
    if (answerValues.length >= 50 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid Response (Jawaban terdeteksi seragam pada seluruh item)."
      };
    }

    // 2. Kalkulasi Skor Mentah (RS) dengan Pembobotan Favorable & Unfavorable
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const ansVal = Number(safeAnswers[q.id]) || 1;
        let finalItemScore = ansVal;

        // Item Unfavorable: STS=4, TS=3, S=2, SS=1
        if (q.type === "Unfavorable") {
          finalItemScore = 5 - ansVal;
        }

        if (rawScores[q.kategori] !== undefined) {
          rawScores[q.kategori] += finalItemScore;
        }
      });
    }

    // 3. Konversi Skor Mentah (RS) ke T-Score, Persentase, & Kategori Norma
    const tScores = {};
    const categories = {};
    const percentages = {};
    const dimensionList = [];

    KK1_DIMENSIONS.forEach((kategori, canonicalIndex) => {
      const rs = rawScores[kategori] || 10;

      // T-Score (Mean RS = 25, SD RS = 5)
      const meanRS = 25;
      const sdRS = 5;
      const tScore = Math.round(50 + 10 * ((rs - meanRS) / sdRS));
      tScores[kategori] = tScore;

      // Hitung Persentase Dominansi (Min Skor 10, Max Skor 40 -> Rentang 30)
      const rawPct = Math.round(((rs - 10) / 30) * 100);
      const pct = Math.max(0, Math.min(100, rawPct));
      percentages[kategori] = pct;

      // Categorization Matrix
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

      dimensionList.push({
        label: kategori,
        categoryKey: kategori,
        canonicalIndex: canonicalIndex,
        rs: rs,
        ts: tScore,
        percentage: pct,
        category: katNorma
      });
    });

    // 4. Ranking Lengkap 1 - 5 (Urut T-Score tertinggi -> RS tertinggi -> urutan kanonik)
    const rankedDimensions = [...dimensionList].sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.rs !== a.rs) return b.rs - a.rs;
      return a.canonicalIndex - b.canonicalIndex;
    });

    const top1 = rankedDimensions[0];
    const top2 = rankedDimensions[1];
    const growthDim = rankedDimensions[4];

    // Deteksi Profil Hibrida / Skor Kembar pada Peringkat #1 dan #2
    const tScoreGapTop2 = top1.ts - top2.ts;
    const isHybridProfile = tScoreGapTop2 <= 3;

    // Sematkan peringkat dan peran pedagogis ke tiap dimensi
    const roleMap = {};
    rankedDimensions.forEach((item, idx) => {
      const rank = idx + 1;
      let roleLabel = `MODULASI (#${rank})`;
      let roleBadgeType = "neutral";

      if (rank === 1) {
        roleLabel = isHybridProfile ? "DOMINAN HIBRIDA (#1)" : "DOMINAN UTAMA (#1)";
        roleBadgeType = "primary";
      } else if (rank === 2) {
        roleLabel = isHybridProfile ? "DOMINAN HIBRIDA (#2)" : "GAYA PENDUKUNG (#2)";
        roleBadgeType = "secondary";
      } else if (rank === 5) {
        roleLabel = "AREA PENGEMBANGAN (#5)";
        roleBadgeType = "growth";
      }

      item.rank = rank;
      item.roleLabel = roleLabel;
      item.roleBadgeType = roleBadgeType;
      item.isDominant = rank === 1;
      item.isSecondary = rank === 2;
      item.isGrowthArea = rank === 5;

      roleMap[item.categoryKey] = item;
    });

    // Pertahankan urutan kanonik 5 dimensi untuk tabel standar di result.html
    const tableRows = KK1_DIMENSIONS.map(kat => roleMap[kat]);

    // 5. Analisis Diferensiasi Profil (Sebaran Skor Tertinggi vs Terendah)
    const tScoreSpread = top1.ts - growthDim.ts;
    let diffKey = "Generalis_Adaptif";
    if (tScoreSpread >= 18) {
      diffKey = "Terspesialisasi";
    } else if (tScoreSpread >= 10) {
      diffKey = "Moderat";
    }

    const diffSource = (rubrikData && rubrikData.diferensiasi_profil) || {};
    const differentiation = {
      key: diffKey,
      spread: tScoreSpread,
      highestLabel: top1.label,
      highestT: top1.ts,
      lowestLabel: growthDim.label,
      lowestT: growthDim.ts,
      ...(diffSource[diffKey] || {
        label: diffKey.replace("_", " "),
        deskripsi: "-"
      })
    };

    // 6. Kalkulasi Spektrum Orientasi Kelas (Teacher-Centered vs. Student-Centered)
    const teacherAvgT = (tScores["Pakar"] + tScores["Otoritas Formal"]) / 2;
    const bridgeAvgT = tScores["Model Personal"];
    const studentAvgT = (tScores["Fasilitator"] + tScores["Delegator"]) / 2;

    const totalPoleWeight = teacherAvgT + bridgeAvgT + studentAvgT || 1;
    const teacherPct = Math.round((teacherAvgT / totalPoleWeight) * 100);
    const bridgePct = Math.round((bridgeAvgT / totalPoleWeight) * 100);
    const studentPct = Math.max(0, 100 - teacherPct - bridgePct);

    // Posisi jarum spektrum 2 kutub (0 = Direktif penuh, 50 = Tengah, 100 = Otonom penuh)
    const poleDelta = studentAvgT - teacherAvgT;
    const axisPositionPct = Math.max(8, Math.min(92, Math.round(50 + poleDelta * 1.5)));

    let spectrumKey = "Seimbang_Adaptif";
    if (teacherAvgT - studentAvgT >= 5) {
      spectrumKey = "Teacher_Centered";
    } else if (studentAvgT - teacherAvgT >= 5) {
      spectrumKey = "Student_Centered";
    }

    const spectrumSource = (rubrikData && rubrikData.spektrum_orientasi) || {};
    const spectrum = {
      key: spectrumKey,
      teacherAvgT: Math.round(teacherAvgT),
      bridgeAvgT: Math.round(bridgeAvgT),
      studentAvgT: Math.round(studentAvgT),
      teacherPct: teacherPct,
      bridgePct: bridgePct,
      studentPct: studentPct,
      axisPositionPct: axisPositionPct,
      ...(spectrumSource[spectrumKey] || {
        label: spectrumKey.replace("_", " "),
        posisi: "-",
        deskripsi: "-",
        iklim_kelas: "-",
        strategi_penyeimbang: "-"
      })
    };

    // 7. Ekstraksi Narasi Utama (#1), Pendukung (#2), Titik Buta (#5), & Arketipe Kombinasi
    const rubrikSource = (rubrikData && rubrikData.rubrik_deskripsi)
      ? rubrikData.rubrik_deskripsi
      : (soalData ? soalData.rubrik_deskripsi : {});

    const primaryNarrative = (rubrikSource && rubrikSource[top1.categoryKey]) || {};
    const secondaryNarrative = (rubrikSource && rubrikSource[top2.categoryKey]) || {};
    const growthDimNarrative = (rubrikSource && rubrikSource[growthDim.categoryKey]) || {};

    const comboKey = `${top1.categoryKey}|${top2.categoryKey}`;
    const comboSource = (rubrikData && rubrikData.kombinasi_arketipe) || {};
    const archetype = comboSource[comboKey] || {
      nama_arketipe: `${top1.label} — ${top2.label}`,
      tagline: primaryNarrative.tagline || "-",
      ringkasan: primaryNarrative.deskripsi || "-",
      sinergi: "-",
      potensi_friksi: "-",
      kunci_keseimbangan: primaryNarrative.rekomendasi || "-"
    };

    // 8. Metadata Laporan & Otorisasi Psikolog
    const metaSource = (rubrikData && rubrikData.metadata_laporan) || {};
    const reportMeta = {
      psikolog_pj: metaSource.psikolog_pj || "Tim Asesmen APACA",
      sipp: metaSource.sipp || "-",
      catatan_reflektif: metaSource.catatan_reflektif || ""
    };

    return {
      isInvalid: false,
      rawScores: rawScores,
      tScores: tScores,
      percentages: percentages,
      categories: categories,

      // Properti Dominan & Ranking Lengkap
      dominantCategory: top1.categoryKey,
      dominantKey: top1.categoryKey,
      secondaryCategory: top2.categoryKey,
      growthCategory: growthDim.categoryKey,
      top1: top1,
      top2: top2,
      growthDim: growthDim,
      isHybridProfile: isHybridProfile,
      tScoreGapTop2: tScoreGapTop2,
      rankedDimensions: rankedDimensions,
      tableRows: tableRows,

      // Modul Diagnostik Mendalam (v2.0)
      archetype: archetype,
      differentiation: differentiation,
      spectrum: spectrum,
      narrative: primaryNarrative, // Backward compatibility
      primaryNarrative: primaryNarrative,
      secondaryNarrative: secondaryNarrative,
      growthNarrative: growthDimNarrative.area_pengembangan_rendah || {},
      reportMeta: reportMeta
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * Dilengkapi pengaman anti-duplikasi agar refresh halaman laporan tidak mengirim ulang.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const safeAnswers = answers || {};
    const session = userSession || {};

    // Guard anti-duplikasi pengiriman pada sesi browser yang sama
    const dedupKey = `pats_gas_sent_KK1_${session.kode_akses || "anon"}_${Object.keys(safeAnswers).length}_${evaluationResult.dominantCategory}`;
    try {
      if (sessionStorage.getItem(dedupKey) === "1") {
        console.log("Sistem Rekap: Data KK1 sesi ini sudah tercatat sebelumnya (skip duplikasi).");
        return;
      }
    } catch (e) {
      // Abaikan jika akses sessionStorage dibatasi
    }

    // Formatting string skor mentah & standard score
    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    const standardScoreStr = Object.entries(evaluationResult.tScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    // Format timestamp lokal (YYYY-MM-DD HH:mm:ss)
    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    // Payload Standar Rekap (FORMAT_A) untuk KK1 (Kompatibel 100% dengan GAS)
    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: session.kode_akses || "-",
      nama_lengkap: session.nama_lengkap || "-",
      asal_instansi: session.asal_instansi || "Khusus",
      daerah: `${session.asal_kabupaten || ""}, ${session.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KK1",
      skor_mentah: skorMentahStr,
      standard_score: standardScoreStr,
      kategori_hasil: `${evaluationResult.categories[evaluationResult.dominantCategory]} ${evaluationResult.dominantCategory}`,
      raw_answers: JSON.stringify(safeAnswers)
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

      try {
        sessionStorage.setItem(dedupKey, "1");
      } catch (e) {
        // Ignore storage error
      }
      console.log("Sistem Rekap: Data pengerjaan KK1 berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error:", error);
    }
  }
};
