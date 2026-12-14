/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS15: APACA Learning Resource Preference Test (LRP)
   Modul Penilaian, Ekstraktor Diagnostik Eksekutif & Automated Rekap System
   Versi Engine: 2.0-Executive (Sinkron penuh dengan rubrik.json v2.0)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS15_Scoring = {
  /**
   * Mengevaluasi jawaban Forced-Choice Ipsative KS15-LRP dan mengekstrak seluruh
   * paket analisa mendalam (9 seksi laporan eksekutif) berdasarkan rubrik.json v2.0.
   *
   * @param {Object} answers     - Jawaban peserta { [qId]: { most, least } }
   * @param {Object} soalData    - Data soal.json
   * @param {Object} rubrikData  - Data rubrik.json v2.0-Executive
   * @param {Object} userSession - (Opsional) Data biodata sesi untuk personalisasi narasi
   */
  evaluate(answers = {}, soalData = {}, rubrikData = {}, userSession = null) {
    // 1. Validasi Kelengkapan Jawaban
    const safeAnswers = answers && typeof answers === "object" ? answers : {};
    const totalQuestions = (soalData && Array.isArray(soalData.questions)) ? soalData.questions.length : 42;
    const totalAnswered = Object.keys(safeAnswers).length;
    const isComplete = totalAnswered >= totalQuestions;

    if (!isComplete) {
      console.warn(`KS15 Engine: Baru terisi ${totalAnswered} dari ${totalQuestions} blok skenario.`);
    }

    // Inisialisasi 14 Artefak Media
    const allResources = [
      "Textbook", "Diagram", "Flashcards",
      "Video", "Lecture", "Podcast",
      "AI", "Internet", "Simulation",
      "Practice Questions", "Real-World Examples", "Tutor", "Peer", "Physical Experiment"
    ];

    const rawScores = {};
    allResources.forEach(r => { rawScores[r] = 0; });

    // 2. Akumulasi Poin Forced Choice (+2 Most, -1 Least, 0 Unchosen)
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const userAns = safeAnswers[q.id];
        if (userAns && typeof userAns === "object" && Array.isArray(q.options)) {
          let mostRes = null;
          let leastRes = null;

          q.options.forEach(opt => {
            if (userAns.most === opt.code || userAns.most === opt.resource) {
              mostRes = opt.resource;
            }
            if (userAns.least === opt.code || userAns.least === opt.resource) {
              leastRes = opt.resource;
            }
          });

          if (mostRes && rawScores[mostRes] !== undefined) {
            rawScores[mostRes] += 2;
          }
          if (leastRes && rawScores[leastRes] !== undefined) {
            rawScores[leastRes] -= 1;
          }
        }
      });
    }

    // 3. Kalkulasi Relative Preference Index (RPI %) & Pengayaan Data dari rubrik.json
    // Rentang RS: -6 s.d. +12 (Range: 18), titik tengah ipsative ~50%
    const rpiScores = {};
    const globalNorms = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_global))
      ? rubrikData.norma_kategorisasi_global
      : [];
    const mediaDetails = (rubrikData && rubrikData.detail_artefak_media)
      ? rubrikData.detail_artefak_media
      : {};

    const findNorm = (pct) => {
      const targetRange =
        pct >= 81 ? "81% - 100%" :
        pct >= 61 ? "61% - 80%" :
        pct >= 41 ? "41% - 60%" :
        pct >= 21 ? "21% - 40%" : "0% - 20%";

      return globalNorms.find(n => n.rentang_skor_persen === targetRange) || {
        kode_level: "TERTIARY",
        rentang_skor_persen: targetRange,
        t_score: "45 ≤ T < 55",
        kategori: "Tertiary Resource (Netral)",
        label_status: "TERTIARY RESOURCE / NETRAL",
        peran_strategis: "Cadangan Fleksibel / Variasi Selingan",
        deskripsi_kondisi: "Media dapat dimanfaatkan sesekali secara situasional.",
        dampak_akademik: "Pemrosesan informasi berjalan standar.",
        tindakan_lanjutan: "Gunakan sebagai variasi pelengkap."
      };
    };

    const resourceRows = allResources.map(r => {
      const rs = rawScores[r];
      const pct = Math.round(((rs - (-6)) / 18) * 100);
      const safePct = Math.max(0, Math.min(100, pct));
      rpiScores[r] = safePct;

      const normMatch = findNorm(safePct);
      const info = mediaDetails[r] || {};

      return {
        resource: r,
        nama_resmi: info.nama_resmi || r,
        kategori: info.kategori || "Umum",
        rs: rs,
        rpi: safePct,
        kode_level: normMatch.kode_level || "TERTIARY",
        kategori_label: normMatch.kategori,
        label_status: normMatch.label_status,
        peran_strategis: normMatch.peran_strategis || "-",
        deskripsi_kondisi: normMatch.deskripsi_kondisi || "-",
        dampak_akademik: normMatch.dampak_akademik || "-",
        tindakan_lanjutan: normMatch.tindakan_lanjutan || "-",
        deskripsi_kognitif: info.deskripsi_kognitif || "-",
        kekuatan_utama: info.kekuatan_utama || "-",
        risiko_friksi: info.risiko_friksi || "-",
        aksi_opener: info.aksi_opener || "-",
        aksi_deep_dive: info.aksi_deep_dive || "-",
        aksi_consolidation: info.aksi_consolidation || "-",
        rekomendasi_tools: Array.isArray(info.rekomendasi_tools) ? info.rekomendasi_tools : [],
        protokol_konversi_jika_dihindari: info.protokol_konversi_jika_dihindari || "-",
        target_konversi_jika_utama: info.target_konversi_jika_utama || "-",
        panduan_peserta_tinggi: info.panduan_peserta_tinggi || "-",
        panduan_peserta_rendah: info.panduan_peserta_rendah || "-",
        panduan_orang_tua_tinggi: info.panduan_orang_tua_tinggi || info.panduan_orang_tua || "-",
        panduan_orang_tua_rendah: info.panduan_orang_tua_rendah || "-",
        panduan_sekolah_tinggi: info.panduan_sekolah_tinggi || info.panduan_sekolah || "-",
        panduan_sekolah_rendah: info.panduan_sekolah_rendah || "-",
        // Legacy fallback fields
        panduan_orang_tua: info.panduan_orang_tua_tinggi || info.panduan_orang_tua || "-",
        panduan_sekolah: info.panduan_sekolah_tinggi || info.panduan_sekolah || "-"
      };
    });

    // 4. Pemeringkatan Hierarchy (Top s.d. Bottom) & Zona Profil
    resourceRows.sort((a, b) => {
      if (b.rpi !== a.rpi) return b.rpi - a.rpi;
      if (b.rs !== a.rs) return b.rs - a.rs;
      return a.resource.localeCompare(b.resource);
    });

    resourceRows.forEach((row, idx) => {
      row.rank = idx + 1;
    });

    const top3Primary = resourceRows.slice(0, 3);
    const reserveZone = resourceRows.slice(3, 6); // Rank #4 - #6 (Zona Cadangan)
    const bottom2Avoided = resourceRows.slice(-2).reverse(); // Paling rendah di posisi pertama

    // 5. Kalkulasi 4 Ekosistem Kategori Utama + Interpretasi Naratif
    const categoryMapping = {
      "Textual & Static Visual": ["Textbook", "Diagram", "Flashcards"],
      "Audio & Dynamic Multimedia": ["Video", "Lecture", "Podcast"],
      "Digital, Interactive & Generative": ["AI", "Internet", "Simulation"],
      "Human, Experiential & Applied": ["Practice Questions", "Real-World Examples", "Tutor", "Peer", "Physical Experiment"]
    };

    const catRubrik = (rubrikData && rubrikData.kategori_sumber_belajar) ? rubrikData.kategori_sumber_belajar : {};
    const categoryScores = {};
    const categoryDetails = [];

    for (const [catName, resList] of Object.entries(categoryMapping)) {
      const sum = resList.reduce((acc, curr) => acc + (rpiScores[curr] || 0), 0);
      const avg = Math.round(sum / resList.length);
      categoryScores[catName] = avg;

      const metaCat = catRubrik[catName] || {};
      // Kalibrasi ambang ipsative (rerata global ~50%)
      let statusKategori = "Seimbang";
      let levelKode = "SEIMBANG";
      let interpretasi = metaCat.interpretasi_seimbang || metaCat.deskripsi || "-";

      if (avg >= 60) {
        statusKategori = "Dominan";
        levelKode = "DOMINAN";
        interpretasi = metaCat.interpretasi_dominan || metaCat.deskripsi || "-";
      } else if (avg < 42) {
        statusKategori = "Rendah";
        levelKode = "RENDAH";
        interpretasi = metaCat.interpretasi_rendah || metaCat.deskripsi || "-";
      }

      // Cari media terkuat di dalam kategori ini
      const topInCat = resList
        .map(r => resourceRows.find(row => row.resource === r))
        .filter(Boolean)
        .sort((a, b) => b.rpi - a.rpi)[0];

      categoryDetails.push({
        key: catName,
        judul: metaCat.judul || catName,
        deskripsi: metaCat.deskripsi || "-",
        score: avg,
        status: statusKategori,
        level_kode: levelKode,
        interpretasi: interpretasi,
        implikasi_belajar: metaCat.implikasi_belajar || "-",
        media_unggulan: topInCat ? `${topInCat.nama_resmi} (${topInCat.rpi}%)` : "-"
      });
    }

    const sortedCategories = [...categoryDetails].sort((a, b) => b.score - a.score);

    // 6. Kalkulasi 4 Indeks Profil Kognitif (Bagian I)
    const avgOf = (list) => {
      if (!list.length) return 0;
      const total = list.reduce((acc, key) => acc + (rpiScores[key] || 0), 0);
      return total / list.length;
    };

    const idxRubrik = (rubrikData && rubrikData.indeks_profil_kognitif) ? rubrikData.indeks_profil_kognitif : {};

    // 6a. Indeks Diferensiasi Profil (Spread & Standar Deviasi)
    const rpiValues = resourceRows.map(r => r.rpi);
    const meanRpi = rpiValues.reduce((a, b) => a + b, 0) / (rpiValues.length || 1);
    const variance = rpiValues.reduce((acc, val) => acc + Math.pow(val - meanRpi, 2), 0) / (rpiValues.length || 1);
    const stdDev = Number(Math.sqrt(variance).toFixed(1));
    const spread = (resourceRows[0]?.rpi || 0) - (resourceRows[resourceRows.length - 1]?.rpi || 0);

    const diffLevel = (spread >= 65 || stdDev >= 22) ? "tinggi" :
                      (spread >= 40 || stdDev >= 14) ? "sedang" : "rendah";
    const diffMeta = (idxRubrik.diferensiasi && idxRubrik.diferensiasi[diffLevel]) || {};

    // 6b. Indeks Kemandirian Belajar (Otonom vs. Terpandu/Sosial)
    const mandiriSet = ["Textbook", "Diagram", "Flashcards", "Video", "Podcast", "AI", "Internet", "Simulation", "Practice Questions"];
    const sosialSet = ["Tutor", "Peer", "Lecture"];
    const avgMandiri = Math.round(avgOf(mandiriSet));
    const avgSosial = Math.round(avgOf(sosialSet));
    const mandiriShare = Math.round((avgMandiri / ((avgMandiri + avgSosial) || 1)) * 100);
    const diffMandiri = avgMandiri - avgSosial;
    const mandiriLevel = diffMandiri >= 10 ? "mandiri" : diffMandiri <= -10 ? "sosial" : "seimbang";
    const mandiriMeta = (idxRubrik.kemandirian && idxRubrik.kemandirian[mandiriLevel]) || {};

    // 6c. Indeks Orientasi Pemrosesan (Aplikatif vs. Konseptual)
    const aplikatifSet = ["Practice Questions", "Real-World Examples", "Physical Experiment", "Simulation"];
    const konseptualSet = ["Textbook", "Diagram", "Lecture", "Flashcards", "Podcast"];
    const avgAplikatif = Math.round(avgOf(aplikatifSet));
    const avgKonseptual = Math.round(avgOf(konseptualSet));
    const aplikatifShare = Math.round((avgAplikatif / ((avgAplikatif + avgKonseptual) || 1)) * 100);
    const diffOrientasi = avgAplikatif - avgKonseptual;
    const orientasiLevel = diffOrientasi >= 10 ? "aplikatif" : diffOrientasi <= -10 ? "konseptual" : "seimbang";
    const orientasiMeta = (idxRubrik.orientasi_pemrosesan && idxRubrik.orientasi_pemrosesan[orientasiLevel]) || {};

    // 6d. Indeks Afinitas Ekosistem (Digital vs. Analog)
    const digitalSet = ["AI", "Internet", "Simulation", "Video", "Podcast"];
    const analogSet = ["Textbook", "Diagram", "Lecture", "Tutor", "Peer", "Physical Experiment", "Flashcards"];
    const avgDigital = Math.round(avgOf(digitalSet));
    const avgAnalog = Math.round(avgOf(analogSet));
    const digitalShare = Math.round((avgDigital / ((avgDigital + avgAnalog) || 1)) * 100);
    const diffDigital = avgDigital - avgAnalog;
    const afinitasLevel = diffDigital >= 10 ? "digital" : diffDigital <= -10 ? "analog" : "seimbang";
    const afinitasMeta = (idxRubrik.afinitas_ekosistem && idxRubrik.afinitas_ekosistem[afinitasLevel]) || {};

    const cognitiveIndices = {
      diferensiasi: {
        judul: idxRubrik.diferensiasi?.judul || "Indeks Diferensiasi Profil",
        subjudul: idxRubrik.diferensiasi?.subjudul || "Spesialis Tajam vs. Generalis Adaptif",
        level: diffLevel,
        nilai_utama: `${spread} poin`,
        metrik_detail: `Rentang ${resourceRows[resourceRows.length - 1]?.rpi || 0}%–${resourceRows[0]?.rpi || 0}% (SD ${stdDev})`,
        persen_bar: Math.min(100, spread),
        label: diffMeta.label || "Selektif Terarah",
        deskripsi: diffMeta.deskripsi || "-",
        implikasi: diffMeta.implikasi || "-"
      },
      kemandirian: {
        judul: idxRubrik.kemandirian?.judul || "Indeks Kemandirian Belajar",
        subjudul: idxRubrik.kemandirian?.subjudul || "Otonom-Mandiri vs. Terpandu-Sosial",
        level: mandiriLevel,
        nilai_utama: `${mandiriShare}% Mandiri`,
        metrik_detail: `Otonom ${avgMandiri}% vs. Relasional ${avgSosial}%`,
        persen_bar: mandiriShare,
        label: mandiriMeta.label || "Hibrida Mandiri-Kolaboratif",
        deskripsi: mandiriMeta.deskripsi || "-",
        implikasi: mandiriMeta.implikasi || "-"
      },
      orientasi_pemrosesan: {
        judul: idxRubrik.orientasi_pemrosesan?.judul || "Indeks Orientasi Pemrosesan",
        subjudul: idxRubrik.orientasi_pemrosesan?.subjudul || "Konseptual-Abstrak vs. Aplikatif-Konkret",
        level: orientasiLevel,
        nilai_utama: `${aplikatifShare}% Aplikatif`,
        metrik_detail: `Aplikatif ${avgAplikatif}% vs. Konseptual ${avgKonseptual}%`,
        persen_bar: aplikatifShare,
        label: orientasiMeta.label || "Integratif Teori-Praktik",
        deskripsi: orientasiMeta.deskripsi || "-",
        implikasi: orientasiMeta.implikasi || "-"
      },
      afinitas_ekosistem: {
        judul: idxRubrik.afinitas_ekosistem?.judul || "Indeks Afinitas Ekosistem",
        subjudul: idxRubrik.afinitas_ekosistem?.subjudul || "Digital-Modern vs. Analog-Tradisional",
        level: afinitasLevel,
        nilai_utama: `${digitalShare}% Digital`,
        metrik_detail: `Digital ${avgDigital}% vs. Analog ${avgAnalog}%`,
        persen_bar: digitalShare,
        label: afinitasMeta.label || "Ekosistem Hibrida (Phygital)",
        deskripsi: afinitasMeta.deskripsi || "-",
        implikasi: afinitasMeta.implikasi || "-"
      }
    };

    // 7. Sistem Arketipe 2 Lapis (Bagian V)
    // Lapis 1: Arketipe Dinamis berbasis Top 2 Kategori (Dijamin 100% muncul)
    const arketipeList = (rubrikData && Array.isArray(rubrikData.arketipe_kategori_dinamis))
      ? rubrikData.arketipe_kategori_dinamis
      : [];

    const catSpread = (sortedCategories[0]?.score || 0) - (sortedCategories[sortedCategories.length - 1]?.score || 0);
    let primaryArchetype = null;

    if (catSpread <= 10) {
      primaryArchetype = arketipeList.find(a => a.kode === "ARC_BALANCED") || null;
    } else {
      const topCat1 = sortedCategories[0]?.key;
      const topCat2 = sortedCategories[1]?.key;
      primaryArchetype = arketipeList.find(a =>
        Array.isArray(a.pasangan_kategori) &&
        a.pasangan_kategori.includes(topCat1) &&
        a.pasangan_kategori.includes(topCat2)
      ) || arketipeList.find(a => a.kode === "ARC_BALANCED") || null;
    }

    if (!primaryArchetype) {
      primaryArchetype = {
        kode: "ARC_BALANCED",
        nama_arketipe: "The Adaptive Polymath Learner",
        julukan: "Pembelajar Adaptif Multi-Ekosistem",
        ringkasan_profil: "Anda memiliki fleksibilitas media belajar yang seimbang lintas kategori.",
        kekuatan_kognitif: "Adaptif terhadap berbagai metode pembelajaran.",
        hidden_trap: "Berisiko belajar tanpa sistem tetap karena terlalu sering berganti format.",
        strategi_anti_jenuh: "Gunakan 3-Step Resource Stack secara konsisten untuk materi berat.",
        rekomendasi_stack_utama: "Padukan media Top 1, Top 2, dan sesi latihan aktif."
      };
    }

    // Lapis 2: Deteksi 7 Pola Klinis Khusus Resource Stack
    const comboRules = (rubrikData && Array.isArray(rubrikData.pola_kombinasi_resource_stack))
      ? rubrikData.pola_kombinasi_resource_stack
      : [];
    const detectedCombinations = [];

    const findCombo = (kode, fallbackText) =>
      comboRules.find(r => r.kode_pola === kode || (r.nama_pola && r.nama_pola.includes(fallbackText)));

    const pAI = rpiScores["AI"] || 0;
    const pSim = rpiScores["Simulation"] || 0;
    const pPQ = rpiScores["Practice Questions"] || 0;
    const pTB = rpiScores["Textbook"] || 0;
    const pDiag = rpiScores["Diagram"] || 0;
    const pLec = rpiScores["Lecture"] || 0;
    const pExp = rpiScores["Physical Experiment"] || 0;
    const pReal = rpiScores["Real-World Examples"] || 0;
    const pPod = rpiScores["Podcast"] || 0;
    const pPeer = rpiScores["Peer"] || 0;
    const pTut = rpiScores["Tutor"] || 0;
    const pNet = rpiScores["Internet"] || 0;
    const pVid = rpiScores["Video"] || 0;
    const pFC = rpiScores["Flashcards"] || 0;

    // Pola 1: Tech & Applied Interactive
    if ((pAI >= 75 || pSim >= 75) && pPQ >= 75 && pTB <= 35) {
      const c = findCombo("POLA_TECH_APPLIED", "Tech & Applied");
      if (c) detectedCombinations.push(c);
    }
    // Pola 2: Classical Textual & Theoretical
    if (pTB >= 75 && pDiag >= 75 && pLec >= 65 && pAI <= 35) {
      const c = findCombo("POLA_CLASSICAL_SCHOLAR", "Classical Textual");
      if (c) detectedCombinations.push(c);
    }
    // Pola 3: Kinesthetic Experiential
    if (pExp >= 75 && pReal >= 75 && pPod <= 35) {
      const c = findCombo("POLA_KINESTHETIC_PRACTITIONER", "Kinesthetic Experiential");
      if (c) detectedCombinations.push(c);
    }
    // Pola 4: Social Collaborative Guided
    if (pPeer >= 75 && pTut >= 75 && pNet <= 35) {
      const c = findCombo("POLA_SOCIAL_COLLABORATIVE", "Social Collaborative");
      if (c) detectedCombinations.push(c);
    }
    // Pola 5: Visual-Audiovisual Concept Integrator
    if (pVid >= 70 && pDiag >= 70 && pPod <= 40) {
      const c = findCombo("POLA_AUDIOVISUAL_CONCEPT", "Visual-Audiovisual");
      if (c) detectedCombinations.push(c);
    }
    // Pola 6: Active Recall Exam Strategist
    if (pPQ >= 70 && pFC >= 65 && pLec <= 45) {
      const c = findCombo("POLA_ACTIVE_EXAM_STRATEGIST", "Active Recall Exam");
      if (c) detectedCombinations.push(c);
    }
    // Pola 7: Autonomous Digital Explorer
    if (pAI >= 70 && pNet >= 70 && pTut <= 45) {
      const c = findCombo("POLA_SELF_DIGITAL_EXPLORER", "Autonomous Digital");
      if (c) detectedCombinations.push(c);
    }

    // 8. Analisis Hidden Traps (Jebakan Belajar & Pemicu Prokrastinasi)
    const hiddenTraps = [
      {
        sumber: `Jebakan Arketipe (${primaryArchetype.nama_arketipe})`,
        pemicu: primaryArchetype.hidden_trap,
        solusi_cepat: primaryArchetype.strategi_anti_jenuh
      }
    ];

    bottom2Avoided.forEach(bot => {
      hiddenTraps.push({
        sumber: `Friksi Media ${bot.nama_resmi} (RPI ${bot.rpi}%)`,
        pemicu: bot.risiko_friksi,
        solusi_cepat: `Jangan jadikan ${bot.resource} sebagai gerbang awal belajar. Alihkan pintu masuk ke ${top3Primary[0].nama_resmi} (${top3Primary[0].rpi}%) sebelum menyentuh format ini.`
      });
    });

    // 9. Protokol "Alchemist": Matriks Konversi Media Avoided -> Primary (Bagian VI)
    const alchemistProtocols = bottom2Avoided.map((avoidedItem, idx) => {
      const targetPrimary = top3Primary[idx] || top3Primary[0];
      return {
        dari_media: avoidedItem.nama_resmi,
        dari_resource: avoidedItem.resource,
        dari_rpi: avoidedItem.rpi,
        gejala_hambatan: avoidedItem.risiko_friksi,
        ke_media: targetPrimary.nama_resmi,
        ke_resource: targetPrimary.resource,
        ke_rpi: targetPrimary.rpi,
        langkah_1_potong_friksi: avoidedItem.protokol_konversi_jika_dihindari,
        langkah_2_konversi_utama: targetPrimary.target_konversi_jika_utama,
        langkah_3_verifikasi: `Setelah inti konsep tertangkap lewat ${targetPrimary.resource}, luangkan maksimal 5–10 menit hanya untuk memeriksa apakah tugas/syarat dari ${avoidedItem.resource} sudah terpenuhi.`
      };
    });

    // 10. Strategy Builder (Anti-Avoided Bug Fix) + Blueprint 60 Menit + Tools (Bagian VII)
    const openerItem = top3Primary[0] || resourceRows[0];
    const deepDiveItem = top3Primary[1] || resourceRows[1] || openerItem;

    // Pilih media Konsolidasi terbaik tanpa pernah memilih media yang masuk bottom2Avoided
    const avoidedNames = new Set(bottom2Avoided.map(b => b.resource));
    const consolidationPool = ["Practice Questions", "Flashcards", "AI", "Diagram", "Simulation", "Peer", "Tutor"];

    const eligibleConsolidation = consolidationPool
      .map(name => resourceRows.find(r => r.resource === name))
      .filter(item => item && !avoidedNames.has(item.resource) && item.rpi >= 45)
      .sort((a, b) => {
        // Prioritaskan skor tertinggi; beri sedikit penalti jika sama persis dengan opener agar alur belajar variatif
        const scoreA = a.rpi - (a.resource === openerItem.resource ? 8 : 0);
        const scoreB = b.rpi - (b.resource === openerItem.resource ? 8 : 0);
        return scoreB - scoreA;
      });

    const consolidationItem = eligibleConsolidation[0] || top3Primary[2] || deepDiveItem;

    const strategyBuilder = {
      opener: openerItem.nama_resmi,
      opener_resource: openerItem.resource,
      opener_rpi: openerItem.rpi,
      opener_aksi: openerItem.aksi_opener,
      deepDive: deepDiveItem.nama_resmi,
      deepDive_resource: deepDiveItem.resource,
      deepDive_rpi: deepDiveItem.rpi,
      deepDive_aksi: deepDiveItem.aksi_deep_dive,
      consolidation: consolidationItem.nama_resmi,
      consolidation_resource: consolidationItem.resource,
      consolidation_rpi: consolidationItem.rpi,
      consolidation_aksi: consolidationItem.aksi_consolidation
    };

    const bpRubrik = rubrikData?.resource_stack_strategy_builder?.blueprint_60_menit || {};
    const blueprint60Menit = [
      {
        fase: "1",
        durasi: bpRubrik.fase_1?.durasi || "Menit 00–10",
        nama: bpRubrik.fase_1?.nama || "OPENER (Pemicu Kognitif)",
        tujuan: bpRubrik.fase_1?.tujuan || "Menurunkan resistensi memulai belajar dan menangkap gambaran besar bab.",
        media_dipakai: `${openerItem.nama_resmi} (RPI ${openerItem.rpi}%)`,
        instruksi_spesifik: openerItem.aksi_opener
      },
      {
        fase: "2",
        durasi: bpRubrik.fase_2?.durasi || "Menit 10–35",
        nama: bpRubrik.fase_2?.nama || "DEEP DIVE (Bedah Inti Materi)",
        tujuan: bpRubrik.fase_2?.tujuan || "Membedah logika inti dan mengklarifikasi bagian sulit.",
        media_dipakai: `${deepDiveItem.nama_resmi} (RPI ${deepDiveItem.rpi}%)`,
        instruksi_spesifik: deepDiveItem.aksi_deep_dive
      },
      {
        fase: "3",
        durasi: bpRubrik.fase_3?.durasi || "Menit 35–50",
        nama: bpRubrik.fase_3?.nama || "ACTIVE CONSOLIDATION (Penguncian Memori)",
        tujuan: bpRubrik.fase_3?.tujuan || "Mengunci memori jangka panjang lewat uji pemanggilan aktif.",
        media_dipakai: `${consolidationItem.nama_resmi} (RPI ${consolidationItem.rpi}%)`,
        instruksi_spesifik: consolidationItem.aksi_consolidation
      },
      {
        fase: "4",
        durasi: bpRubrik.fase_4?.durasi || "Menit 50–60",
        nama: bpRubrik.fase_4?.nama || "MICRO-REVIEW & COOLING DOWN",
        tujuan: bpRubrik.fase_4?.tujuan || "Mengunci 3 poin penting dan memulihkan energi fokus.",
        media_dipakai: "Refleksi Mandiri 3-Poin + Istirahat Tanpa Layar",
        instruksi_spesifik: `Tulis 3 hal yang baru Anda kuasai hari ini, catat 1 pertanyaan tersisa untuk dibedah di sesi berikutnya menggunakan ${openerItem.resource}, lalu berdiri dan regangkan tubuh selama 5 menit.`
      }
    ];

    const skenarioRubrik = rubrikData?.resource_stack_strategy_builder?.skenario_taktis || {};
    const skenarioTaktis = {
      mode_materi_baru: {
        judul: skenarioRubrik.mode_materi_baru?.judul || "Mode A: Menaklukkan Bab Baru / Materi Sulit",
        pola_waktu: skenarioRubrik.mode_materi_baru?.pola_waktu || "40% Opener ➔ 45% Deep Dive ➔ 15% Cek Pemahaman",
        aturan_emas: skenarioRubrik.mode_materi_baru?.aturan_emas || "-",
        rangkaian_personal: `Mulai dengan ${openerItem.resource} ➔ bedah detail via ${deepDiveItem.resource} ➔ hindari langsung membuka ${bottom2Avoided[0]?.resource || "media penghambat"} di awal sesi.`
      },
      mode_persiapan_ujian: {
        judul: skenarioRubrik.mode_persiapan_ujian?.judul || "Mode B: Akselerasi Persiapan Ujian (H-7 s.d. H-1)",
        pola_waktu: skenarioRubrik.mode_persiapan_ujian?.pola_waktu || "15% Ulas Ringkasan ➔ 65% Active Recall ➔ 20% Bedah Error Log",
        aturan_emas: skenarioRubrik.mode_persiapan_ujian?.aturan_emas || "-",
        rangkaian_personal: `Alokasikan mayoritas waktu pada ${consolidationItem.resource} (RPI ${consolidationItem.rpi}%) dan gunakan ${openerItem.resource} khusus untuk menambal topik yang masih salah.`
      }
    };

    const recommendedTools = top3Primary.map(item => ({
      resource: item.resource,
      nama_resmi: item.nama_resmi,
      rpi: item.rpi,
      tools: item.rekomendasi_tools
    }));

    // 11. Playbook Aksi 3 Perspektif (Peserta, Orang Tua, Sekolah) — Bersih & Terpisah (Bagian VIII)
    const playbook = {
      peserta: {
        kekuatan_utama: top3Primary.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_peserta_tinggi
        })),
        mitigasi_friksi: bottom2Avoided.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_peserta_rendah
        }))
      },
      orang_tua: {
        fasilitasi_utama: top3Primary.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_orang_tua_tinggi
        })),
        peringatan_hindari: bottom2Avoided.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_orang_tua_rendah
        }))
      },
      sekolah: {
        strategi_utama: top3Primary.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_sekolah_tinggi
        })),
        akomodasi_hindari: bottom2Avoided.map(item => ({
          nama_resmi: item.nama_resmi,
          rpi: item.rpi,
          panduan: item.panduan_sekolah_rendah
        }))
      }
    };

    // 12. Executive Clinical Summary Dinamis (Bagian I)
    const namaPeserta = (userSession && userSession.nama_lengkap && userSession.nama_lengkap.trim() !== "")
      ? userSession.nama_lengkap.trim()
      : "Peserta";
    const domCat = sortedCategories[0];
    const top1 = top3Primary[0];
    const top2 = top3Primary[1];
    const bot1 = bottom2Avoided[0];
    const bot2 = bottom2Avoided[1];

    const executiveSummary = {
      headline: `${primaryArchetype.nama_arketipe} — ${primaryArchetype.julukan}`,
      paragraf_1: `Berdasarkan pemetaan preferensi media belajar KS15-LRP, ${namaPeserta} menunjukkan profil utama bertipe ${primaryArchetype.nama_arketipe} (${primaryArchetype.julukan}) dengan dominasi terkuat pada ekosistem ${domCat ? domCat.judul : "belajar terpilih"} (${domCat ? domCat.score : 0}%). Pemicu akselerasi kognitif paling tajam berada pada ${top1.nama_resmi} (${top1.rpi}%) diikuti ${top2.nama_resmi} (${top2.rpi}%). Secara struktural, pola sebaran skor menempatkan ${namaPeserta} pada kategori ${cognitiveIndices.diferensiasi.label} dengan kecenderungan gaya belajar ${cognitiveIndices.kemandirian.label}.`,
      paragraf_2: `Sebaliknya, titik friksi energi terbesar muncul ketika materi dipaksakan hanya melalui ${bot1.nama_resmi} (${bot1.rpi}%)${bot2 ? ` maupun ${bot2.nama_resmi} (${bot2.rpi}%)` : ""}. Kondisi ini tidak menandakan keterbatasan kemampuan intelektual, melainkan tingginya biaya kelelahan mental (cognitive load) pada format tersebut. Strategi paling menguntungkan adalah menjadikan ${top1.resource} sebagai pintu masuk 10 menit pertama, mengunci pemahaman melalui ${consolidationItem.resource}, serta menerapkan Protokol Alchemist setiap kali berhadapan dengan materi berformat ${bot1.resource}.`
    };

    // 13. Metadata Laporan & Sinkronisasi Psikolog Penanggung Jawab
    const meta = {
      kode_tes: rubrikData?.kode_tes || "KS15",
      nama_tes: rubrikData?.nama_tes || "APACA Learning Resource Preference Test (LRP)",
      versi_rubrik: rubrikData?.versi_rubrik || "2.0-Executive",
      informasi_umum: rubrikData?.informasi_umum || "",
      psikolog: {
        nama: rubrikData?.psikolog_penanggung_jawab?.nama || "Tim Asesmen APACA",
        sipp: rubrikData?.psikolog_penanggung_jawab?.sipp || "-"
      },
      catatan_metodologis: rubrikData?.catatan_metodologis || null,
      norma_kategorisasi_global: globalNorms,
      panduan_alchemist: rubrikData?.panduan_alchemist || {
        judul: "Protokol 'Alchemist': Seni Mengonversi Media yang Dihindari",
        pengantar: "Terjemahkan materi dari media penghambat ke media utama Anda dalam 10 menit pertama."
      },
      rencana_eksperimen_14_hari: rubrikData?.rencana_eksperimen_14_hari || {
        pengantar: "",
        tahapan: []
      },
      completionInfo: {
        totalAnswered: totalAnswered,
        totalQuestions: totalQuestions,
        isComplete: isComplete
      }
    };

    return {
      isInvalid: false,
      // Field inti (kompatibel 100% dengan sistem lama & GAS)
      rpiScores: rpiScores,
      resourceRows: resourceRows,
      top3Primary: top3Primary,
      reserveZone: reserveZone,
      bottom2Avoided: bottom2Avoided,
      categoryScores: categoryScores,
      categoryDetails: categoryDetails,
      sortedCategories: sortedCategories,
      detectedCombinations: detectedCombinations,
      strategyBuilder: strategyBuilder,
      // Ekstraksi Diagnostik Eksekutif v2.0
      executiveSummary: executiveSummary,
      cognitiveIndices: cognitiveIndices,
      primaryArchetype: primaryArchetype,
      hiddenTraps: hiddenTraps,
      alchemistProtocols: alchemistProtocols,
      blueprint60Menit: blueprint60Menit,
      skenarioTaktis: skenarioTaktis,
      recommendedTools: recommendedTools,
      playbook: playbook,
      meta: meta
    };
  },

  /**
   * Mengirimkan Hasil Rekap KS15 ke Google Apps Script (Dipertahankan utuh)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const top3Str = evaluationResult.top3Primary.map(m => `${m.resource}: ${m.rpi}%`).join(", ");
    const bot2Str = evaluationResult.bottom2Avoided.map(m => `${m.resource}: ${m.rpi}%`).join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Sekolah / Kampus",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KS15",
      skor_mentah: `Top 3: [${top3Str}]`,
      standard_score: `Avoided: [${bot2Str}]`,
      kategori_hasil: `Primary: ${evaluationResult.top3Primary[0] ? evaluationResult.top3Primary[0].resource : "Netral"}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS15: Data LRP berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS15:", error);
    }
  }
};
