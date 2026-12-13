/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU8: APACA Leadership & Soft Skills Assessment (ALSA)
   Versi 2.0 (Executive Diagnostic Engine)
   - Kalkulasi 50 Skenario SJT (Bobot 1-4 per Opsi) & 5 Dimensi Utama
   - Konversi T-Score (Mean = 50, SD = 10)
   - Sintesis Arketipe Kepemimpinan, Psikodinamika Kesenjangan, & Audit SJT
   - Sinkronisasi Penuh dengan rubrik.json v2.0
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU8_Scoring = {
  /**
   * Evaluasi Jawaban KU8 secara komprehensif
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !Array.isArray(soalData.questions)) {
      return { isInvalid: true, message: "Data soal KU8 tidak ditemukan atau format tidak valid." };
    }

    const DIM_ORDER = [
      "Decision_Making",
      "Time_Management",
      "Teamwork",
      "Situational_Leadership",
      "Conflict_Resolution"
    ];

    const DIM_CODE_MAP = {
      Decision_Making: "DM",
      Time_Management: "TM",
      Teamwork: "TW",
      Situational_Leadership: "SL",
      Conflict_Resolution: "CR"
    };

    const DIM_DEFAULT_NAMES = {
      Decision_Making: "Pengambilan Keputusan (Decision Making)",
      Time_Management: "Manajemen Waktu & Skala Prioritas (Time Management)",
      Teamwork: "Kerja Sama & Sinergi Tim (Teamwork)",
      Situational_Leadership: "Kepemimpinan Situasional (Situational Leadership)",
      Conflict_Resolution: "Resolusi Konflik & Komunikasi Konstruktif (Conflict Resolution)"
    };

    const dimScores = {
      Decision_Making: 0,
      Time_Management: 0,
      Teamwork: 0,
      Situational_Leadership: 0,
      Conflict_Resolution: 0
    };

    // Penampung Audit SJT (Distribusi Poin & Log Item)
    const pointCounts = { 4: 0, 3: 0, 2: 0, 1: 0 };
    const optionCodeCounts = {};
    const itemLogs = [];

    const questionMap = new Map(soalData.questions.map(q => [Number(q.id), q]));
    let answeredCount = 0;

    // Helper ekstraksi teks soal & opsi secara defensif
    const getQuestionText = (qObj) => {
      if (!qObj) return "";
      return qObj.scenario || qObj.pertanyaan || qObj.question || qObj.text || qObj.soal || qObj.deskripsi || "";
    };

    const getOptionText = (opt) => {
      if (!opt) return "";
      return opt.text || opt.label || opt.opsi || opt.jawaban || opt.deskripsi || "";
    };

    // 1. Iterasi 50 Skenario SJT
    for (let i = 1; i <= 50; i++) {
      const qObj = questionMap.get(i);
      const rawChoice = answers ? (answers[i] || answers[`${i}`]) : null;
      const chosenCode = rawChoice ? String(rawChoice).trim() : null;

      if (chosenCode && qObj && Array.isArray(qObj.options)) {
        const opt = qObj.options.find(o => String(o.code).trim() === chosenCode);
        if (opt && typeof opt.points === "number") {
          let dimKey = "Decision_Making";
          if (i >= 1 && i <= 10) dimKey = "Decision_Making";
          else if (i >= 11 && i <= 20) dimKey = "Time_Management";
          else if (i >= 21 && i <= 30) dimKey = "Teamwork";
          else if (i >= 31 && i <= 40) dimKey = "Situational_Leadership";
          else if (i >= 41 && i <= 50) dimKey = "Conflict_Resolution";

          const pts = opt.points;
          dimScores[dimKey] += pts;
          answeredCount++;

          if (pointCounts[pts] !== undefined) {
            pointCounts[pts]++;
          }
          optionCodeCounts[chosenCode] = (optionCodeCounts[chosenCode] || 0) + 1;

          const optimalOpt = qObj.options.find(o => o.points === 4) || null;
          itemLogs.push({
            id: i,
            dimKey: dimKey,
            dimCode: DIM_CODE_MAP[dimKey],
            chosenCode: chosenCode,
            points: pts,
            scenarioText: getQuestionText(qObj),
            chosenText: getOptionText(opt),
            optimalCode: optimalOpt ? optimalOpt.code : "-",
            optimalText: optimalOpt ? getOptionText(optimalOpt) : ""
          });
        }
      }
    }

    // Validasi Pengerjaan Lengkap
    if (answeredCount < 50) {
      return {
        isInvalid: true,
        message: `Pengerjaan belum lengkap (${answeredCount}/50 skenario terisi). Silakan lengkapi seluruh jawaban.`
      };
    }

    // 2. Kalkulasi Skor Total & T-Score (Mean = 50, SD = 10)
    const totalRawScore = Object.values(dimScores).reduce((a, b) => a + b, 0);
    const totalTScore = Math.round(50 + 10 * ((totalRawScore - 125) / 20));

    const dimTScores = {};
    DIM_ORDER.forEach(key => {
      dimTScores[key] = Math.round(50 + 10 * ((dimScores[key] - 25) / 5));
    });

    // 3. Ekstraksi Norma Global dari rubrik.json
    const globalNormList = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_global))
      ? rubrikData.norma_kategorisasi_global
      : [];

    const fallbackGlobal = {
      kode_level: "CAPABLE",
      min_t_score: 45,
      min_raw_score: 120,
      rentang_t_score: "45 ≤ T < 55",
      skor_mentah_total: "120 - 144",
      kategori: "Capable (Sedang)",
      indikasi_kesiapan: "Memenuhi standar dasar kerja sama dan operasional harian, namun masih membutuhkan pendampingan terstruktur saat berhadapan dengan dilema krisis besar.",
      implikasi_manajerial: "Cenderung tampil stabil dalam rutinitas yang memiliki SOP jelas.",
      rekomendasi_penempatan: {
        sekolah_osis: "Anggota aktif Seksi Bidang OSIS atau Koordinator Sub-divisi kecil.",
        kampus_bem: "Staf Ahli/Staf Divisi senior atau penanggung jawab teknis kegiatan skala kecil-menengah.",
        korporasi_profesional: "Individual Contributor atau Staf Operasional dengan program leadership coaching."
      }
    };

    const matchedGlobal = globalNormList.find(
      n => totalTScore >= n.min_t_score || totalRawScore >= n.min_raw_score
    ) || globalNormList[globalNormList.length - 1] || fallbackGlobal;

    // 4. Ekstraksi Detail Diagnostik per Dimensi dari rubrik.json
    const getDimCategoryDetail = (dimKey, score) => {
      const dimRubrik = (rubrikData && rubrikData.dimensi_utama && rubrikData.dimensi_utama[dimKey])
        ? rubrikData.dimensi_utama[dimKey].kategori_skor
        : null;

      if (!dimRubrik) {
        return {
          kategori: "Capable",
          deskripsi_perilaku: "-",
          indikator_perilaku: [],
          risiko_titik_buta: "-",
          efek_domino_tim: "-",
          saran_pengembangan: "-",
          rencana_aksi_30_60_90: { hari_1_30: "-", hari_31_60: "-", hari_61_90: "-" },
          pertanyaan_refleksi: [],
          toolkit_rekomendasi: []
        };
      }

      if (score >= 35) return dimRubrik.Sangat_Tinggi;
      if (score >= 29) return dimRubrik.Tinggi;
      if (score >= 23) return dimRubrik.Sedang;
      if (score >= 17) return dimRubrik.Rendah;
      return dimRubrik.Sangat_Rendah;
    };

    const dimDetails = {};
    DIM_ORDER.forEach(key => {
      dimDetails[key] = getDimCategoryDetail(key, dimScores[key]);
    });

    // 5. Pemeringkatan Dimensi (Terkuat -> Terlemah)
    const rankedDimensions = DIM_ORDER.map((key, idx) => {
      const dimMeta = (rubrikData && rubrikData.dimensi_utama && rubrikData.dimensi_utama[key]) || {};
      const rs = dimScores[key];
      const ts = dimTScores[key];
      return {
        key: key,
        code: dimMeta.kode || DIM_CODE_MAP[key],
        nama: dimMeta.nama || DIM_DEFAULT_NAMES[key],
        fokus: dimMeta.fokus_pengukuran || "",
        rawScore: rs,
        tScore: ts,
        percentage: Math.round((rs / 40) * 100),
        defaultOrder: idx,
        detail: dimDetails[key]
      };
    }).sort((a, b) => {
      if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
      if (b.tScore !== a.tScore) return b.tScore - a.tScore;
      return a.defaultOrder - b.defaultOrder;
    }).map((item, rankIdx) => ({
      ...item,
      rank: rankIdx + 1
    }));

    const topStrength = rankedDimensions[0];
    const secondStrength = rankedDimensions[1];
    const secondaryBottleneck = rankedDimensions[3];
    const primaryBottleneck = rankedDimensions[4];

    // 6. Penentuan Arketipe Gaya Kepemimpinan (Kombinasi Top-2 atau BALANCED)
    const spread = topStrength.rawScore - primaryBottleneck.rawScore;
    const isBalancedArchetype = spread <= 3;
    const archetypeKey = isBalancedArchetype
      ? "BALANCED"
      : `${topStrength.code}_${secondStrength.code}`;

    const archetypeBank = (rubrikData && rubrikData.arketipe_kepemimpinan) || {};
    const matchedArchetype = archetypeBank[archetypeKey] || archetypeBank.BALANCED || {
      nama_arketipe: "The Versatile Leader",
      julukan: "Pemimpin Adaptif Multidimensi",
      filosofi_memimpin: "-",
      kekuatan_alami: "-",
      gaya_keputusan_krisis: "-",
      ekosistem_ideal: "-",
      pemicu_burnout: "-",
      rekan_duet_ideal: "-"
    };

    // 7. Psikodinamika Lintas-Dimensi (Indeks Keseimbangan & Matriks Kesenjangan)
    const dinamikaBank = (rubrikData && rubrikData.dinamika_lintas_dimensi) || {};
    const indeksBank = dinamikaBank.indeks_keseimbangan || {};

    let balanceKey = "MODERATE_DIFFERENTIATED";
    if (spread <= 5) {
      balanceKey = "BALANCED_ALL_ROUNDER";
    } else if (spread <= 10) {
      balanceKey = "MODERATE_DIFFERENTIATED";
    } else {
      balanceKey = "SPIKY_SPECIALIST";
    }

    const balanceProfile = indeksBank[balanceKey] || {
      label: "Differentiated Profile",
      batas_maks_selisih: 10,
      deskripsi: "Terdapat variasi alami antara dimensi unggulan dan area pengembangan Anda."
    };

    const gapKey = `${topStrength.code}_${primaryBottleneck.code}`;
    const matriksKesenjangan = dinamikaBank.matriks_kesenjangan || {};
    const gapAnalysis = (spread === 0)
      ? "Seluruh 5 dimensi kompetensi Anda berada pada tingkat skor yang setara tanpa kesenjangan ekstrem, menunjukkan pola kapabilitas yang sangat simetris."
      : (matriksKesenjangan[gapKey] || `Kekuatan utama Anda pada ${topStrength.nama} perlu diimbangi dengan penguatan bertahap pada ${primaryBottleneck.nama} agar efektivitas kepemimpinan tetap optimal.`);

    // 8. Audit Pola Respons Situasional (SJT Analytics)
    const metodologiBank = (rubrikData && rubrikData.panduan_metodologi_dan_audit) || {};
    const distInterp = metodologiBank.interpretasi_distribusi_sjt || {};

    const sjtDistribution = {
      poin_4: {
        count: pointCounts[4],
        pct: Math.round((pointCounts[4] / 50) * 100),
        label: "Respons Taktis Optimal (4 Poin)",
        interpretasi: distInterp.poin_4 || ""
      },
      poin_3: {
        count: pointCounts[3],
        pct: Math.round((pointCounts[3] / 50) * 100),
        label: "Respons Fungsional Aman (3 Poin)",
        interpretasi: distInterp.poin_3 || ""
      },
      poin_2: {
        count: pointCounts[2],
        pct: Math.round((pointCounts[2] / 50) * 100),
        label: "Respons Kurang Taktis (2 Poin)",
        interpretasi: distInterp.poin_2 || ""
      },
      poin_1: {
        count: pointCounts[1],
        pct: Math.round((pointCounts[1] / 50) * 100),
        label: "Respons Reaktif / Berisiko (1 Poin)",
        interpretasi: distInterp.poin_1 || ""
      }
    };

    // Cek Konsistensi & Variasi Pola Pilihan
    const uniqueOptionCount = Object.keys(optionCodeCounts).length;
    const maxSameOptionFreq = Math.max(...Object.values(optionCodeCounts), 0);
    const meanPts = totalRawScore / 50;
    const variancePts = itemLogs.reduce((acc, item) => acc + Math.pow(item.points - meanPts, 2), 0) / 50;
    const sdPts = Number(Math.sqrt(variancePts).toFixed(2));

    let consistencyStatus = "Tinggi (Pola Respons Valid & Terdiferensiasi)";
    let consistencyCode = "HIGH_VALIDITY";
    let consistencyDesc = "Pola jawaban Anda menunjukkan pertimbangan situasional yang aktif dan bervariasi sesuai konteks dilema tiap skenario, tanpa indikasi pengisian acak atau seragam.";

    if (uniqueOptionCount <= 1 || maxSameOptionFreq >= 38) {
      consistencyStatus = "Perlu Perhatian (Kecenderungan Pilihan Seragam)";
      consistencyCode = "UNIFORM_PATTERN";
      consistencyDesc = "Terdeteksi frekuensi pemilihan kode opsi yang sangat seragam di sebagian besar skenario. Disarankan meninjau ulang hasil ini bersama fasilitator untuk memastikan tiap skenario dibaca secara mendalam.";
    } else if (sdPts <= 0.45) {
      consistencyStatus = "Sangat Stabil (Konsistensi Judgment Tinggi)";
      consistencyCode = "HIGH_STABILITY";
      consistencyDesc = "Tingkat kematangan judgment Anda sangat konsisten dari skenario pertama hingga terakhir dengan fluktuasi kualitas keputusan yang minimal.";
    }

    // Ekstrak Sorotan Skenario Terbaik & Area Pengembangan
    const topDimItems = itemLogs.filter(x => x.dimKey === topStrength.key);
    const bestScenarioRaw =
      topDimItems.find(x => x.points === 4 && x.scenarioText) ||
      topDimItems.find(x => x.points === 4) ||
      itemLogs.find(x => x.points === 4 && x.scenarioText) ||
      [...itemLogs].sort((a, b) => b.points - a.points)[0] ||
      null;

    const lowDimItems = itemLogs.filter(x => x.dimKey === primaryBottleneck.key);
    const growthScenarioRaw =
      [...lowDimItems].sort((a, b) => a.points - b.points).find(x => x.points <= 2 && x.scenarioText) ||
      [...lowDimItems].sort((a, b) => a.points - b.points)[0] ||
      [...itemLogs].sort((a, b) => a.points - b.points)[0] ||
      null;

    const formatHighlight = (item) => {
      if (!item) return null;
      const dMeta = (rubrikData && rubrikData.dimensi_utama && rubrikData.dimensi_utama[item.dimKey]) || {};
      return {
        id: item.id,
        dimKey: item.dimKey,
        dimCode: item.dimCode,
        dimNama: dMeta.nama || DIM_DEFAULT_NAMES[item.dimKey],
        points: item.points,
        chosenCode: item.chosenCode,
        scenarioText: item.scenarioText,
        chosenText: item.chosenText,
        optimalCode: item.optimalCode,
        optimalText: item.optimalText
      };
    };

    // 9. Peta Jalan 90 Hari (Otomatis dari 2 Dimensi Terendah)
    const buildRoadmapItem = (dimObj, priorityNumber) => ({
      prioritas: priorityNumber,
      dimKey: dimObj.key,
      code: dimObj.code,
      nama: dimObj.nama,
      rawScore: dimObj.rawScore,
      tScore: dimObj.tScore,
      kategori: dimObj.detail.kategori || "-",
      rencana_aksi_30_60_90: dimObj.detail.rencana_aksi_30_60_90 || {
        hari_1_30: "-",
        hari_31_60: "-",
        hari_61_90: "-"
      },
      pertanyaan_refleksi: dimObj.detail.pertanyaan_refleksi || [],
      toolkit_rekomendasi: dimObj.detail.toolkit_rekomendasi || []
    });

    const roadmap90Days = {
      prioritas1: buildRoadmapItem(primaryBottleneck, 1),
      prioritas2: buildRoadmapItem(secondaryBottleneck, 2)
    };

    // 10. Metadata Lembaga & Penanggung Jawab
    const penanggungJawab = (rubrikData && rubrikData.psikolog_penanggung_jawab)
      ? rubrikData.psikolog_penanggung_jawab
      : { nama: "Tim Asesmen APACA", sipp: "-" };

    return {
      isInvalid: false,

      // Backward-compatible properties
      totalRawScore: totalRawScore,
      totalTScore: totalTScore,
      globalCategory: matchedGlobal.kategori,
      globalRec: matchedGlobal.indikasi_kesiapan,
      dimScores: dimScores,
      dimTScores: dimTScores,
      dimDetails: dimDetails,

      // Executive Diagnostic v2.0 properties
      meta: {
        kodeTes: (rubrikData && rubrikData.kode_tes) || "KU8",
        namaTes: (rubrikData && rubrikData.nama_tes) || "APACA Leadership & Soft Skills Assessment (ALSA)",
        versiRubrik: (rubrikData && rubrikData.versi_rubrik) || "2.0-Executive-Diagnostic",
        informasiUmum: (rubrikData && rubrikData.informasi_umum) || "",
        penanggungJawab: penanggungJawab
      },
      globalDetail: matchedGlobal,
      rankedDimensions: rankedDimensions,
      topStrength: topStrength,
      secondStrength: secondStrength,
      primaryBottleneck: primaryBottleneck,
      secondaryBottleneck: secondaryBottleneck,
      archetype: {
        kodeKombinasi: archetypeKey,
        isBalanced: isBalancedArchetype,
        ...matchedArchetype
      },
      crossDimensionDynamics: {
        spread: spread,
        balanceKey: balanceKey,
        balanceProfile: balanceProfile,
        gapKey: gapKey,
        gapAnalysis: gapAnalysis
      },
      sjtAudit: {
        distribution: sjtDistribution,
        consistency: {
          status: consistencyStatus,
          kodeStatus: consistencyCode,
          skorVariasiSD: sdPts,
          uniqueOptionCount: uniqueOptionCount,
          deskripsi: consistencyDesc
        },
        highlights: {
          bestScenario: formatHighlight(bestScenarioRaw),
          growthScenario: formatHighlight(growthScenarioRaw)
        }
      },
      roadmap90Days: roadmap90Days,
      methodology: metodologiBank
    };
  },

  /**
   * Mengirimkan Hasil Rekap KU8 ke Google Apps Script (GAS)
   * Struktur payload dijaga identik agar kompatibel penuh dengan database rekap.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const ds = evaluationResult.dimScores;
    const scoreStr = `DM:${ds.Decision_Making}, TM:${ds.Time_Management}, TW:${ds.Teamwork}, SL:${ds.Situational_Leadership}, CR:${ds.Conflict_Resolution}`;

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KU8",
      skor_mentah: `Leadership Index: ${evaluationResult.totalRawScore}/200 (T-Score: ${evaluationResult.totalTScore})`,
      standard_score: `${scoreStr} | T-Total:${evaluationResult.totalTScore}`,
      kategori_hasil: `Kategori: ${evaluationResult.globalCategory}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU8: Data ALSA berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU8:", error);
    }
  }
};
