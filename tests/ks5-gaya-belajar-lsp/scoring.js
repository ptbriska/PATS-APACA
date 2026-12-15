/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS5 (v2.0)::
   Learning Style Preference Test (LSP) - Executive Student Profiler (SD-SMA)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS5_Scoring = {
  /**
   * Helper: Ekstrak nama singkat sub-dimensi dari format "Klaster - Nama"
   */
  _extractCluster(kategori) {
    return (kategori || "").split(" - ")[0]?.trim() || "Lainnya";
  },

  _extractShortName(kategori) {
    const parts = (kategori || "").split(" - ");
    return parts.length > 1 ? parts.slice(1).join(" - ").trim() : (kategori || "-");
  },

  /**
   * Helper: Menentukan objek norma global berdasarkan persentase skor (0-100)
   */
  _resolveNorma(pct, normaList) {
    const fallback = {
      rentang_skor_persen: "0% - 25%",
      kategori: "Sangat Rendah (Avoidance)",
      label_status: "ZONA FRIKSI",
      kode_warna: "rose",
      deskripsi_kondisi: "-",
      implikasi_tindakan: "-"
    };

    if (!Array.isArray(normaList) || normaList.length === 0) return fallback;

    if (pct >= 76) {
      return normaList.find(n => n.rentang_skor_persen === "76% - 100%") || normaList[0];
    }
    if (pct >= 51) {
      return normaList.find(n => n.rentang_skor_persen === "51% - 75%") || normaList[1] || fallback;
    }
    if (pct >= 26) {
      return normaList.find(n => n.rentang_skor_persen === "26% - 50%") || normaList[2] || fallback;
    }
    return normaList.find(n => n.rentang_skor_persen === "0% - 25%") || normaList[normaList.length - 1] || fallback;
  },

  /**
   * Bab 1.3: Evaluasi Indeks Validitas & Konsistensi Respon (memanfaatkan item Validasi 73-80 + distribusi jawaban)
   */
  _evaluateValidity(answers, soalData, rubrikData) {
    const questions = soalData?.questions || [];
    const totalQuestions = questions.length;
    const answeredEntries = Object.entries(answers || {}).filter(([, val]) => val !== undefined && val !== null && val !== "");
    const totalAnswered = answeredEntries.length;

    // Distribusi pilihan jawaban (1-4)
    const optionFreq = {};
    answeredEntries.forEach(([, val]) => {
      const k = String(val);
      optionFreq[k] = (optionFreq[k] || 0) + 1;
    });

    const maxFreq = Math.max(0, ...Object.values(optionFreq));
    const maxOptionRatio = totalAnswered > 0 ? maxFreq / totalAnswered : 1;
    const uniqueOptionsCount = Object.keys(optionFreq).length;
    const completionRate = totalQuestions > 0 ? Math.round((totalAnswered / totalQuestions) * 100) : 0;

    // Olah butir Validasi (Item 73-80) jika tersedia di soal.json
    let valScoreSum = 0;
    let valCount = 0;
    questions.forEach(q => {
      if (!q.kategori || !q.kategori.toLowerCase().includes("validasi")) return;
      const rawVal = answers[q.id];
      if (rawVal === undefined || rawVal === null || rawVal === "") return;
      const numVal = Number(rawVal);
      if (Number.isNaN(numVal)) return;

      const itemScore = q.type === "Unfavorable" ? (5 - numVal) : numVal;
      valScoreSum += itemScore;
      valCount += 1;
    });

    // Persentase indeks item validasi (0-100)
    let validationItemPct = null;
    if (valCount > 0) {
      const vMin = valCount * 1;
      const vMax = valCount * 4;
      validationItemPct = Math.round(((valScoreSum - vMin) / (vMax - vMin)) * 100);
    }

    // Penentuan tingkat validitas akhir
    let statusKey = "tinggi";
    if (
      completionRate < 85 ||
      uniqueOptionsCount <= 1 ||
      maxOptionRatio >= 0.85 ||
      (validationItemPct !== null && validationItemPct < 45)
    ) {
      statusKey = "perlu_verifikasi";
    } else if (
      completionRate < 95 ||
      maxOptionRatio >= 0.70 ||
      (validationItemPct !== null && validationItemPct < 65)
    ) {
      statusKey = "moderat";
    }

    const panduan = rubrikData?.panduan_validitas?.[statusKey] || {
      label: statusKey.toUpperCase(),
      kode_warna: "teal",
      deskripsi: "-"
    };

    return {
      statusKey,
      label: panduan.label,
      kode_warna: panduan.kode_warna,
      deskripsi: panduan.deskripsi,
      completionRate,
      totalAnswered,
      totalQuestions,
      uniqueOptionsCount,
      dominanceBiasPct: Math.round(maxOptionRatio * 100),
      validationItemCount: valCount,
      validationItemPct
    };
  },

  /**
   * Bab 2.3: Evaluasi Indeks Fleksibilitas Modalitas (Unimodal / Bimodal / Multimodal / Eksploratif)
   */
  _evaluateModalityFlexibility(modalityList, rubrikData) {
    const sorted = [...(modalityList || [])].sort((a, b) => b.score - a.score);
    const maxScore = sorted[0]?.score ?? 0;
    const minScore = sorted[sorted.length - 1]?.score ?? 0;
    const spread = maxScore - minScore;

    let typeKey = "unimodal";
    let activeChannels = [];

    if (maxScore < 51) {
      typeKey = "eksploratif";
      activeChannels = sorted.slice(0, 2);
    } else {
      // Kanal dianggap kuat/aktif jika >= 65% ATAU >= 51% dengan selisih maksimal 12 poin dari skor puncak
      activeChannels = sorted.filter(m => m.score >= 65 || (m.score >= 51 && (maxScore - m.score) <= 12));
      if (activeChannels.length >= 3) {
        typeKey = "multimodal";
      } else if (activeChannels.length === 2) {
        typeKey = "bimodal";
      } else {
        typeKey = "unimodal";
      }
    }

    const info = rubrikData?.profil_fleksibilitas_modalitas?.[typeKey] || {
      judul: typeKey.toUpperCase(),
      deskripsi: "-",
      kelebihan: "-",
      risiko: "-",
      saran_utama: "-"
    };

    return {
      typeKey,
      ...info,
      spread,
      activeChannelNames: activeChannels.map(c => c.shortName),
      activeChannelCount: activeChannels.length
    };
  },

  /**
   * Bab 2.2: Ekstraksi Arketipe Personal (Modalitas x Pemrosesan) + Narasi Sintesis 4 Pilar
   */
  _evaluateArchetype(topDominants, percentages, rubrikData) {
    const modShort = topDominants["Modalitas"]?.shortName || "Visual";
    const procShort = topDominants["Pemrosesan"]?.shortName || "Concrete";
    const envShort = topDominants["Lingkungan"]?.shortName || "Structured";
    const intShort = topDominants["Interaksi"]?.shortName || "Mandiri";

    const archetypeKey = `${modShort} + ${procShort}`;
    const archetypeData = rubrikData?.kamus_arketipe?.[archetypeKey] || {
      gelar: `Pembelajar ${modShort} - ${procShort}`,
      tagline: "Kombinasi unik antara jalur serap utama dan pola pengolahan informasi siswa.",
      narasi_inti: "Siswa memadukan kekuatan modalitas utama dan gaya pemrosesan dominannya untuk membangun pemahaman akademik secara efektif.",
      kekuatan_super: "Adaptif dalam mengoptimalkan jalur belajar andalannya.",
      tantangan_khas: "Membutuhkan penyesuaian metode saat format pelajaran tidak sesuai kanal dominannya."
    };

    const modPct = topDominants["Modalitas"]?.score ?? 0;
    const procPct = topDominants["Pemrosesan"]?.score ?? 0;
    const envPct = topDominants["Lingkungan"]?.score ?? 0;
    const intPct = topDominants["Interaksi"]?.score ?? 0;

    // Sintesis naratif utuh merangkai 4 klaster agar terasa seperti rangkuman konsultasi psikolog
    const narasiSintesis4Pilar =
      `Secara keseluruhan, arsitektur belajar siswa bertumpu pada kanal ${modShort} (${modPct}%) ` +
      `yang diolah dengan pola pikir ${procShort} (${procPct}%). ` +
      `Daya serap terbaiknya paling mudah menyala ketika berada di ekosistem ${envShort} (${envPct}%) ` +
      `dengan pola interaksi belajar berbasis ${intShort} (${intPct}%).`;

    return {
      key: archetypeKey,
      ...archetypeData,
      narasi_sintesis_4_pilar: narasiSintesis4Pilar
    };
  },

  /**
   * Bab 2.4: Deteksi Dinamika Silang & Paradoks Internal Antar-Dimensi
   */
  _detectParadoxDynamics(percentages, rubrikData) {
    const p = (key) => percentages[key] ?? 0;
    const rules = [
      { id: "kelompok_vs_quiet", dims: ["Interaksi - Kelompok", "Lingkungan - Quiet"], threshold: 60 },
      { id: "global_vs_structured", dims: ["Pemrosesan - Global", "Lingkungan - Structured"], threshold: 60 },
      { id: "kinestetik_vs_indoor", dims: ["Modalitas - Kinestetik", "Lingkungan - Indoor"], threshold: 60 },
      { id: "reflective_vs_kelompok", dims: ["Pemrosesan - Reflective", "Interaksi - Kelompok"], threshold: 60 },
      { id: "mandiri_vs_mentor", dims: ["Interaksi - Mandiri", "Interaksi - Guru / Mentor"], threshold: 60 },
      { id: "concrete_vs_intuitive", dims: ["Pemrosesan - Concrete", "Pemrosesan - Intuitive"], threshold: 60 },
      { id: "teknologi_vs_quiet", dims: ["Interaksi - Teknologi", "Lingkungan - Quiet"], threshold: 60 },
      { id: "visual_vs_auditori_seimbang", dims: ["Modalitas - Visual", "Modalitas - Auditori"], threshold: 65 }
    ];

    const catalog = rubrikData?.dinamika_paradoks || [];
    const matched = [];

    rules.forEach(rule => {
      const s1 = p(rule.dims[0]);
      const s2 = p(rule.dims[1]);
      if (s1 >= rule.threshold && s2 >= rule.threshold) {
        const entry = catalog.find(item => item.id === rule.id);
        if (entry) {
          matched.push({
            ...entry,
            dimensi_terkait: [
              { nama: this._extractShortName(rule.dims[0]), skor: s1 },
              { nama: this._extractShortName(rule.dims[1]), skor: s2 }
            ],
            intensitas_rata2: Math.round((s1 + s2) / 2)
          });
        }
      }
    });

    // Urutkan berdasarkan intensitas tertinggi, ambil maksimal 3 agar laporan padat dan fokus
    matched.sort((a, b) => b.intensitas_rata2 - a.intensitas_rata2);
    return matched.slice(0, 3);
  },

  /**
   * Bab 6: Penyusun Playbook Taktis (Ekosistem Belajar, Kit Ujian 3 Fase, Tools & Prompt AI)
   */
  _buildTacticalPlaybook(topDominants, diagnosticsByKategori) {
    const getDiag = (dimKey) => diagnosticsByKategori[topDominants[dimKey]?.name] || null;

    const topMod = getDiag("Modalitas");
    const topProc = getDiag("Pemrosesan");
    const topEnv = getDiag("Lingkungan");
    const topInt = getDiag("Interaksi");

    // 6.1 Cetak Biru Ekosistem & Ritual Belajar
    const ekosistemRitual = [
      topEnv ? { fokus: `Tata Ruang & Suasana (${topEnv.shortName})`, panduan: topEnv.ekosistem_ritual } : null,
      topMod ? { fokus: `Alat Bantu Indrawi (${topMod.shortName})`, panduan: topMod.ekosistem_ritual } : null,
      topInt ? { fokus: `Ritme Interaksi (${topInt.shortName})`, panduan: topInt.ekosistem_ritual } : null
    ].filter(Boolean);

    // 6.2 Kit Ujian 3 Fase (H-7, H-1, Hari-H)
    const sumberUjian = [topMod, topProc, topEnv].filter(Boolean);
    const strategiUjian = {
      h_min_7: sumberUjian.map(d => ({ dimensi: d.shortName, aksi: d.strategi_ujian?.h_min_7 })).filter(x => x.aksi),
      h_min_1: sumberUjian.map(d => ({ dimensi: d.shortName, aksi: d.strategi_ujian?.h_min_1 })).filter(x => x.aksi),
      hari_h: sumberUjian.map(d => ({ dimensi: d.shortName, aksi: d.strategi_ujian?.hari_h })).filter(x => x.aksi)
    };

    // 6.3 Stack Aplikasi & Prompt AI Personal
    const rawTools = [
      ...(topMod?.rekomendasi_tools || []),
      ...(topProc?.rekomendasi_tools || []),
      ...(topEnv?.rekomendasi_tools || []),
      ...(topInt?.rekomendasi_tools || [])
    ];
    // Hilangkan duplikasi dan batasi 6 tools paling relevan
    const rekomendasiTools = [...new Set(rawTools)].slice(0, 6);

    const promptAI = [
      topMod?.prompt_ai_belajar ? { label: `Prompt Utama — Optimasi ${topMod.shortName}`, prompt: topMod.prompt_ai_belajar } : null,
      topProc?.prompt_ai_belajar ? { label: `Prompt Penguat — Pola Pikir ${topProc.shortName}`, prompt: topProc.prompt_ai_belajar } : null,
      (topInt?.shortName === "Teknologi" && topInt?.prompt_ai_belajar)
        ? { label: `Prompt Bonus — Interaksi ${topInt.shortName}`, prompt: topInt.prompt_ai_belajar }
        : null
    ].filter(Boolean);

    return {
      ekosistemRitual,
      strategiUjian,
      rekomendasiTools,
      promptAI
    };
  },

  /**
   * Bab 7: Buku Panduan untuk Orang Tua & Guru (Do's & Don'ts)
   */
  _buildCompanionGuide(topDominants, diagnosticsByKategori) {
    const pillars = ["Modalitas", "Pemrosesan", "Lingkungan", "Interaksi"];
    const lakukan = [];
    const hindari = [];

    pillars.forEach(p => {
      const diag = diagnosticsByKategori[topDominants[p]?.name];
      if (!diag?.panduan_pendamping) return;

      (diag.panduan_pendamping.lakukan || []).forEach(item => {
        lakukan.push({ klaster: p, dimensi: diag.shortName, teks: item });
      });
      (diag.panduan_pendamping.hindari || []).forEach(item => {
        hindari.push({ klaster: p, dimensi: diag.shortName, teks: item });
      });
    });

    return { lakukan, hindari };
  },

  /**
   * Bab 8.1: Roadmap Aksi 30 Hari (4 Minggu Terpersonalisasi)
   */
  _buildRoadmap30Days(topDominants, frictionZone, diagnosticsByKategori) {
    const topEnv = diagnosticsByKategori[topDominants["Lingkungan"]?.name];
    const topMod = diagnosticsByKategori[topDominants["Modalitas"]?.name];
    const topProc = diagnosticsByKategori[topDominants["Pemrosesan"]?.name];
    const topInt = diagnosticsByKategori[topDominants["Interaksi"]?.name];
    const lowestDim = frictionZone[0] || null;

    return [
      {
        minggu: "Minggu 1",
        tema: "Kalibrasi Ruang & Ritme Belajar",
        basis: topEnv ? `Lingkungan: ${topEnv.shortName} (${topEnv.score}%)` : "Lingkungan Belajar",
        target_aksi: topEnv?.aksi_mingguan || "Tetapkan satu sudut belajar rapi dan jam belajar harian yang konsisten."
      },
      {
        minggu: "Minggu 2",
        tema: "Implementasi Teknik Serap & Catat",
        basis: topMod && topProc
          ? `Modalitas ${topMod.shortName} (${topMod.score}%) + ${topProc.shortName} (${topProc.score}%)`
          : "Modalitas & Pemrosesan",
        target_aksi: [topMod?.aksi_mingguan, topProc?.aksi_mingguan].filter(Boolean).join(" Dilanjutkan dengan: ")
      },
      {
        minggu: "Minggu 3",
        tema: "Latihan Protokol Konversi Zona Friksi",
        basis: lowestDim ? `Area Friksi: ${lowestDim.shortName} (${lowestDim.score}%)` : "Adaptasi Mata Pelajaran Tersulit",
        target_aksi: lowestDim?.strategi_konversi
          || "Pilih satu mata pelajaran yang paling membuat bosan dan terjemahkan materinya ke format belajar andalanmu."
      },
      {
        minggu: "Minggu 4",
        tema: "Evaluasi Retensi & Optimalisasi Interaksi",
        basis: topInt ? `Interaksi: ${topInt.shortName} (${topInt.score}%)` : "Dinamika Interaksi",
        target_aksi: topInt?.aksi_mingguan || "Evaluasi peningkatan hasil ulangan atau kecepatan paham selama 3 minggu terakhir dan sesuaikan pola belajar."
      }
    ];
  },

  /**
   * FUNGSI UTAMA: Menghitung Skor Mentah (RS), Indeks Persentase, Norma,
   * Validitas, Arketipe, Paradoks, Zona Kekuatan/Friksi, Playbook, Panduan Pendamping, & Roadmap 30 Hari
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const questions = soalData?.questions || [];

    // 1. Pemeriksaan Awal: Jawaban Kosong Total atau Invariance Mutlak (1 pilihan untuk semua soal)
    const validAnswerValues = Object.values(safeAnswers).filter(v => v !== undefined && v !== null && v !== "");
    const totalAnswered = validAnswerValues.length;

    if (totalAnswered === 0) {
      return {
        isInvalid: true,
        message: "DATA KOSONG: Tidak ditemukan jawaban peserta untuk sesi tes KS5 ini."
      };
    }

    const uniqueAnswers = new Set(validAnswerValues.map(String));
    if (totalAnswered >= 60 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "INVALID - INATTENTIVE RESPONDING: Jawaban terdeteksi seragam mutlak pada seluruh butir soal sehingga profil tidak dapat dianalisis."
      };
    }

    // 2. Hitung Skor Mentah per Kategori (mengabaikan item kosong agar tidak mendistorsi skor Unfavorable)
    const rawScores = {};
    const itemCounts = {};

    questions.forEach(q => {
      if (!q.kategori || q.kategori.toLowerCase().includes("validasi")) return;

      const rawVal = safeAnswers[q.id];
      if (rawVal === undefined || rawVal === null || rawVal === "") return;

      const ansVal = Number(rawVal);
      if (Number.isNaN(ansVal) || ansVal < 1 || ansVal > 4) return;

      const finalItemScore = q.type === "Unfavorable" ? (5 - ansVal) : ansVal;

      if (!rawScores[q.kategori]) {
        rawScores[q.kategori] = 0;
        itemCounts[q.kategori] = 0;
      }

      rawScores[q.kategori] += finalItemScore;
      itemCounts[q.kategori] += 1;
    });

    // Pastikan seluruh 16 kategori dari rubrik tetap terpetakan meski ada kategori yang 0 terisi
    const rubrikDesc = rubrikData?.rubrik_deskripsi || {};
    const normaList = rubrikData?.norma_kategorisasi_global || [];
    const allCategories = Object.keys(rubrikDesc).length > 0 ? Object.keys(rubrikDesc) : Object.keys(rawScores);

    // 3. Kalkulasi Persentase Dominasi (Psub) & Diagnostik Super Lengkap
    // Formula KS5: Psub(%) = (RSsub - RSmin) / (RSmax - RSmin) * 100
    const percentages = {};
    const levels = {};
    const detailedDiagnostics = [];
    const diagnosticsByKategori = {};

    const groupedScores = {
      "Modalitas": [],
      "Pemrosesan": [],
      "Lingkungan": [],
      "Interaksi": []
    };

    allCategories.forEach(kategori => {
      const count = itemCounts[kategori] || 0;
      const rs = rawScores[kategori] || 0;
      const rsMin = count * 1;
      const rsMax = count * 4;
      const range = rsMax - rsMin;

      const pct = range > 0 ? Math.max(0, Math.min(100, Math.round(((rs - rsMin) / range) * 100))) : 0;
      percentages[kategori] = pct;

      const levelObj = this._resolveNorma(pct, normaList);
      levels[kategori] = levelObj.kategori;

      const klaster = this._extractCluster(kategori);
      const shortName = this._extractShortName(kategori);
      const dimInfo = rubrikDesc[kategori] || {};

      const diagObj = {
        kategori,
        klaster: dimInfo.klaster || klaster,
        shortName,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        rawScore: rs,
        itemCount: count,
        score: pct,
        level: levelObj.kategori,
        label_status: levelObj.label_status,
        kode_warna: levelObj.kode_warna || "navy",
        deskripsi_kondisi: levelObj.deskripsi_kondisi || "-",
        implikasi_tindakan: levelObj.implikasi_tindakan || "-",
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        karakteristik_belajar: dimInfo.karakteristik_belajar || [],
        jebakan_belajar: dimInfo.jebakan_belajar || [],
        rekomendasi_strategi: dimInfo.rekomendasi_strategi || "-",
        protokol_belajar_harian: dimInfo.protokol_belajar_harian || [],
        strategi_ujian: dimInfo.strategi_ujian || { h_min_7: "-", h_min_1: "-", hari_h: "-" },
        narasi_friksi: dimInfo.narasi_friksi || "-",
        strategi_konversi: dimInfo.strategi_konversi || "-",
        ekosistem_ritual: dimInfo.ekosistem_ritual || "-",
        rekomendasi_tools: dimInfo.rekomendasi_tools || [],
        prompt_ai_belajar: dimInfo.prompt_ai_belajar || "",
        panduan_pendamping: dimInfo.panduan_pendamping || { lakukan: [], hindari: [] },
        aksi_mingguan: dimInfo.aksi_mingguan || "-"
      };

      detailedDiagnostics.push(diagObj);
      diagnosticsByKategori[kategori] = diagObj;

      if (groupedScores[klaster]) {
        groupedScores[klaster].push({
          name: kategori,
          shortName,
          judul_dimensi: diagObj.judul_dimensi,
          score: pct,
          level: levelObj.kategori,
          label_status: levelObj.label_status
        });
      }
    });

    // Urutkan diagnostik dari skor tertinggi ke terendah
    detailedDiagnostics.sort((a, b) => b.score - a.score);

    // 4. Cari Top Dominant per 4 Klaster Utama + Deteksi Skor Seri (Dual-Dominant)
    const topDominants = {};
    for (const dim in groupedScores) {
      if (groupedScores[dim].length > 0) {
        groupedScores[dim].sort((a, b) => b.score - a.score);
        const primary = groupedScores[dim][0];
        const secondary = groupedScores[dim][1];
        const isTied = Boolean(secondary && primary.score >= 51 && secondary.score === primary.score);

        topDominants[dim] = {
          ...primary,
          isDualDominant: isTied,
          secondaryName: isTied ? secondary.name : null,
          secondaryShortName: isTied ? secondary.shortName : null,
          displayTitle: isTied ? `${primary.shortName} & ${secondary.shortName}` : primary.shortName
        };
      } else {
        topDominants[dim] = {
          name: "-",
          shortName: "-",
          displayTitle: "-",
          score: 0,
          level: "-",
          label_status: "-",
          isDualDominant: false
        };
      }
    }

    // 5. Pisahkan Zona Kekuatan (Bab 4) & Zona Friksi / Blind Spot (Bab 5)
    let strengthZone = detailedDiagnostics.filter(d => d.score >= 51);
    if (strengthZone.length === 0) {
      // Fallback jika semua skor siswa <= 50%: tampilkan 3 skor relatif tertinggi agar Bab 4 tetap bermakna
      strengthZone = detailedDiagnostics.slice(0, 3);
    }

    const ascendingDiagnostics = [...detailedDiagnostics].sort((a, b) => a.score - b.score);
    const strictFrictions = ascendingDiagnostics.filter(d => d.score <= 25);
    let frictionZone = [];
    if (strictFrictions.length >= 2) {
      frictionZone = strictFrictions.slice(0, 4);
    } else {
      // Ambil seluruh Zona Friksi (<=25%) + lengkapi dari skor terendah Transisional (<=50%) hingga maksimal 3 dimensi
      const lowCandidates = ascendingDiagnostics.filter(d => d.score <= 50);
      frictionZone = lowCandidates.length > 0 ? lowCandidates.slice(0, 3) : ascendingDiagnostics.slice(0, 2);
    }

    // 6. Bangun Seluruh Modul Analisa Lanjutan (Bab 1.3, 2.2, 2.3, 2.4, 6, 7, 8)
    const validity = this._evaluateValidity(safeAnswers, soalData, rubrikData);
    const modalityFlexibility = this._evaluateModalityFlexibility(groupedScores["Modalitas"], rubrikData);
    const archetype = this._evaluateArchetype(topDominants, percentages, rubrikData);
    const paradoxDynamics = this._detectParadoxDynamics(percentages, rubrikData);
    const tacticalPlaybook = this._buildTacticalPlaybook(topDominants, diagnosticsByKategori);
    const companionGuide = this._buildCompanionGuide(topDominants, diagnosticsByKategori);
    const roadmap30Days = this._buildRoadmap30Days(topDominants, frictionZone, diagnosticsByKategori);

    return {
      isInvalid: false,
      // Metadata & Konteks (Bab 1)
      meta: {
        kode_tes: rubrikData?.kode_tes || "KS5",
        nama_tes: rubrikData?.nama_tes || "Learning Style Preference Test (LSP)",
        versi_instrumen: rubrikData?.versi_instrumen || "KS5 - LSP Versi Edu 2.0 (SD-SMA)",
        informasi_kognitif: rubrikData?.informasi_kognitif || "",
        psikolog_penanggung_jawab: rubrikData?.psikolog_penanggung_jawab || { nama: "Tim Asesmen APACA", sipp: "-" }
      },
      validity,
      // Skor Inti (Kompatibel Penuh dengan Versi Lama)
      rawScores,
      percentages,
      levels,
      groupedScores,
      topDominants,
      // Ringkasan Eksekutif & Sintesis (Bab 2)
      archetype,
      modalityFlexibility,
      paradoxDynamics,
      // Diagnostik Lengkap & Pembagian Zona (Bab 3, 4, 5)
      normaGlobal: normaList,
      detailedDiagnostics,
      strengthZone,
      frictionZone,
      // Playbook, Pendamping & Roadmap (Bab 6, 7, 8)
      tacticalPlaybook,
      companionGuide,
      roadmap30Days,
      catatanTindakLanjut: rubrikData?.catatan_tindak_lanjut || null
    };
  },

  /**
   * Mengirimkan Hasil Rekap ke Google Sheets (100% kompatibel dengan skema kolom GAS yang ada)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const topSummary = Object.entries(evaluationResult.topDominants || {})
      .map(([dim, data]) => `${dim}: ${data.displayTitle || data.shortName} (${data.score}%)`)
      .join(" | ");

    const archetypeTitle = evaluationResult.archetype?.gelar || "PROFIL TEREKAM";
    const validityTag = evaluationResult.validity?.statusKey
      ? evaluationResult.validity.statusKey.toUpperCase()
      : "VALID";

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession?.kode_akses || "-",
      nama_lengkap: userSession?.nama_lengkap || "-",
      asal_instansi: userSession?.asal_instansi || "Umum",
      daerah: "Umum",
      kode_modul: "KS5",
      skor_mentah: JSON.stringify(evaluationResult.percentages || {}),
      standard_score: topSummary,
      kategori_hasil: `${archetypeTitle} [${validityTag}]`,
      raw_answers: JSON.stringify(answers || {})
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data KS5 v2.0 (LSP) berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS5:", error);
    }
  }
};
