/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS6: Multiple Intelligence Inventory (AMII)
   Versi 2.0 - Terintegrasi Penuh dengan rubrik.json v2.0
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS6_STANDARD_DIMENSIONS = [
  "Linguistik",
  "Logika-Matematika",
  "Visual-Spasial",
  "Musikal",
  "Kinestetik",
  "Interpersonal",
  "Intrapersonal",
  "Naturalis"
];

const KS6_Scoring = {
  /**
   * Normalisasi nama dimensi agar tahan terhadap variasi spasi/kapitalisasi
   */
  _normalizeKey(str) {
    return String(str || "").trim().toLowerCase().replace(/\s+/g, " ");
  },

  /**
   * Mencari objek norma berdasarkan nilai T-Score
   */
  _resolveNorma(tScore, normaList) {
    const fallback = {
      kategori: "Sangat Rendah",
      label_status: "LATENT / ENERGY DRAINER",
      percentile: "< 7%",
      level_narasi: "rendah",
      deskripsi_kondisi: "Potensi ini berada pada fase laten dan bukan jalur alami utama kognisi Anda."
    };

    if (!Array.isArray(normaList) || normaList.length === 0) return fallback;

    const sortedNorma = [...normaList].sort((a, b) => (b.min_t ?? 0) - (a.min_t ?? 0));
    const matched = sortedNorma.find(n => tScore >= (n.min_t ?? 0));
    return matched || sortedNorma[sortedNorma.length - 1] || fallback;
  },

  /**
   * Evaluasi indikator kualitas & validitas pola jawaban
   */
  _evaluateResponseQuality(answers, rubrikData) {
    const values = Object.values(answers).map(v => Number(v)).filter(v => !isNaN(v) && v >= 1 && v <= 4);
    const total = values.length;
    const indikatorBank = rubrikData?.indikator_validitas_respons || {};

    if (total === 0) {
      return {
        kode: "valid_cenderung_moderat",
        status: "DATA JAWABAN TERBATAS",
        kode_warna: "amber",
        deskripsi: "Sebagian item belum terjawab lengkap. Lengkapi seluruh 80 butir pernyataan untuk akurasi psikometrik maksimal.",
        statistik: { totalTerjawab: 0, persenEkstrem: 0, persenModerat: 0 }
      };
    }

    const ekstremCount = values.filter(v => v === 1 || v === 4).length;
    const moderatCount = values.filter(v => v === 2 || v === 3).length;
    const persenEkstrem = Math.round((ekstremCount / total) * 100);
    const persenModerat = Math.round((moderatCount / total) * 100);

    let kode = "valid_diferensiasi_baik";
    if (persenEkstrem >= 78) {
      kode = "valid_cenderung_ekstrem";
    } else if (persenModerat >= 80) {
      kode = "valid_cenderung_moderat";
    }

    const template = indikatorBank[kode] || {
      status: "VALID & TERDIFERENSIASI BAIK",
      kode_warna: "teal",
      deskripsi: "Pola jawaban Anda menunjukkan konsistensi reflektif yang sehat."
    };

    return {
      kode,
      status: template.status,
      kode_warna: template.kode_warna || "teal",
      deskripsi: template.deskripsi,
      statistik: {
        totalTerjawab: total,
        persenEkstrem,
        persenModerat
      }
    };
  },

  /**
   * Menentukan Arketipe Profil Keseluruhan berdasarkan bentuk grafik radar 8 dimensi
   */
  _evaluateProfileArchetype(sortedDimensions, rubrikData) {
    const scores = sortedDimensions.map(d => d.tScore);
    const meanT = Number((scores.reduce((sum, v) => sum + v, 0) / scores.length).toFixed(1));
    const variance = scores.reduce((sum, v) => sum + Math.pow(v - meanT, 2), 0) / scores.length;
    const sdT = Number(Math.sqrt(variance).toFixed(1));

    const top1 = sortedDimensions[0];
    const top3 = sortedDimensions[2] || sortedDimensions[sortedDimensions.length - 1];
    const bottom1 = sortedDimensions[sortedDimensions.length - 1];

    const gapT = top1.tScore - bottom1.tScore;
    const top1VsTop3Gap = top1.tScore - top3.tScore;
    const highCount = sortedDimensions.filter(d => d.tScore >= 55).length;
    const veryHighCount = sortedDimensions.filter(d => d.tScore >= 65).length;

    let key = "generalis_adaptif";
    if (highCount === 0 || top1.tScore < 52) {
      key = "potensi_eksploratif";
    } else if ((highCount <= 2 && gapT >= 16) || (top1VsTop3Gap >= 10 && top1.tScore >= 58)) {
      key = "spesialis_tajam";
    } else if (highCount >= 3 && gapT >= 12) {
      key = "hibrida_strategis";
    }

    const bank = rubrikData?.arketipe_profil_keseluruhan || {};
    const selected = bank[key] || {
      nama_arketipe: "Profil Generalis Adaptif",
      tagline: "Keseimbangan lintas dimensi dengan daya adaptasi tinggi.",
      analisis: "Sebaran skor kecerdasan Anda menunjukkan fleksibilitas yang baik di berbagai ranah.",
      strategi_utama: "Pilih 1 hingga 2 dimensi teratas sebagai spesialisasi utama Anda."
    };

    return {
      kode: key,
      nama_arketipe: selected.nama_arketipe,
      tagline: selected.tagline,
      analisis: selected.analisis,
      strategi_utama: selected.strategi_utama,
      metrik: {
        rataRataT: meanT,
        simpanganBakuT: sdT,
        rentangGapT: gapT,
        jumlahDimensiTinggi: highCount,
        jumlahDimensiSuperior: veryHighCount
      }
    };
  },

  /**
   * Menghitung 4 Klaster Kognitif Makro (rata-rata pasangan dimensi)
   */
  _evaluateCognitiveClusters(dimensionDetails, rubrikData) {
    const clusterDefs = rubrikData?.klaster_kognitif_makro || [];
    const normaList = rubrikData?.norma_kategorisasi_global || [];

    const clusters = clusterDefs.map(cluster => {
      const members = (cluster.dimensi || [])
        .map(dimName => dimensionDetails.find(d => this._normalizeKey(d.kategori) === this._normalizeKey(dimName)))
        .filter(Boolean);

      const avgT = members.length > 0
        ? Math.round(members.reduce((sum, m) => sum + m.tScore, 0) / members.length)
        : 50;

      const norma = this._resolveNorma(avgT, normaList);
      const barPercent = Math.max(8, Math.min(100, Math.round(((avgT - 20) / 60) * 100)));

      return {
        id: cluster.id,
        nama_klaster: cluster.nama_klaster,
        dimensi: cluster.dimensi,
        fokus_otak: cluster.fokus_otak,
        deskripsi: cluster.deskripsi,
        avgTScore: avgT,
        kategori: norma.kategori,
        label_status: norma.label_status,
        barPercent
      };
    });

    const sortedClusters = [...clusters].sort((a, b) => b.avgTScore - a.avgTScore);
    return {
      list: clusters,
      dominant: sortedClusters[0] || null,
      secondary: sortedClusters[1] || null
    };
  },

  /**
   * Mencocokkan kombinasi karir Top 1 + Top 2 secara presisi (28/28 pasangan)
   */
  _matchCareerCombination(top1, top2, rubrikData) {
    const careerList = rubrikData?.pedoman_rekomendasi_karir || [];
    const norm1 = this._normalizeKey(top1.kategori);
    const norm2 = this._normalizeKey(top2.kategori);

    const matched = careerList.find(item => {
      if (Array.isArray(item.dimensi) && item.dimensi.length === 2) {
        const dA = this._normalizeKey(item.dimensi[0]);
        const dB = this._normalizeKey(item.dimensi[1]);
        return (dA === norm1 && dB === norm2) || (dA === norm2 && dB === norm1);
      }
      const key1 = this._normalizeKey(`${top1.kategori} + ${top2.kategori}`);
      const key2 = this._normalizeKey(`${top2.kategori} + ${top1.kategori}`);
      const target = this._normalizeKey(item.kombinasi_dominan);
      return target === key1 || target === key2;
    });

    if (matched) {
      return {
        kombinasi_dominan: `${top1.kategori} + ${top2.kategori}`,
        julukan_persona: matched.julukan_persona || "The Hybrid Thinker",
        analisis_potensi: matched.analisis_potensi || "-",
        program_studi_utama: matched.rekomendasi_program_studi_utama || [],
        program_studi_lintas_disiplin: matched.rekomendasi_program_studi_lintas_disiplin || [],
        profesi_klasik: matched.rekomendasi_profesi_klasik || [],
        profesi_modern: matched.rekomendasi_profesi_modern || [],
        peran_tim_ideal: matched.peran_tim_ideal || "-",
        potensi_wirausaha: matched.potensi_wirausaha || "-",
        // Alias kompatibilitas versi lama
        combo: `${top1.kategori} + ${top2.kategori}`,
        studi: [...(matched.rekomendasi_program_studi_utama || []), ...(matched.rekomendasi_program_studi_lintas_disiplin || [])].join(", "),
        profesi: [...(matched.rekomendasi_profesi_klasik || []), ...(matched.rekomendasi_profesi_modern || [])].join(", "),
        analisis: matched.analisis_potensi || "-"
      };
    }

    // Pengaman darurat jika rubrik tidak memuat kombinasi tertentu
    return {
      kombinasi_dominan: `${top1.kategori} + ${top2.kategori}`,
      julukan_persona: "The Cross-Disciplinary Innovator",
      analisis_potensi: `Sinergi unik antara kekuatan ${top1.kategori} dan dukungan ${top2.kategori} menciptakan pendekatan pemecahan masalah yang adaptif dan lintas disiplin.`,
      program_studi_utama: [`Program studi inti berbasis ${top1.kategori}`],
      program_studi_lintas_disiplin: [`Program studi terapan lintas ${top1.kategori} & ${top2.kategori}`],
      profesi_klasik: [`Spesialis bidang ${top1.kategori}`],
      profesi_modern: [`Strategis lintas disiplin ${top1.kategori} & ${top2.kategori}`],
      peran_tim_ideal: `Penghubung perspektif ${top1.kategori} dan ${top2.kategori} dalam penyelesaian masalah tim.`,
      potensi_wirausaha: `Jasa konsultasi atau produk inovatif yang memadukan keunggulan ${top1.kategori} dan ${top2.kategori}.`,
      combo: `${top1.kategori} + ${top2.kategori}`,
      studi: `Program studi lintas ${top1.kategori} dan ${top2.kategori}`,
      profesi: `Profesi terapan berbasis ${top1.kategori} dan ${top2.kategori}`,
      analisis: `Kombinasi strategis antara ${top1.kategori} dan ${top2.kategori}.`
    };
  },

  /**
   * Analisa kesenjangan kognitif (Cognitive Gap) antara skor tertinggi dan terendah
   */
  _evaluateCognitiveGap(top1, bottom1, rubrikData) {
    const gapValue = top1.tScore - bottom1.tScore;
    const gapBank = rubrikData?.dinamika_kesenjangan_kognitif || {};

    let level = "rendah";
    if (gapValue >= 20) {
      level = "tinggi";
    } else if (gapValue >= 12) {
      level = "menengah";
    }

    const template = gapBank[level] || {
      label: `Rentang Kesenjangan ${gapValue} Poin`,
      analisis: "Terdapat perbedaan alami antara dimensi terkuat dan terendah Anda.",
      nasihat_psikolog: "Fokuskan energi terbesar Anda pada dimensi puncak sambil membangun strategi kompensasi yang cerdas."
    };

    return {
      level,
      gapValue,
      tertinggi: { kategori: top1.kategori, tScore: top1.tScore },
      terendah: { kategori: bottom1.kategori, tScore: bottom1.tScore },
      label: template.label,
      analisis: template.analisis,
      nasihat_psikolog: template.nasihat_psikolog
    };
  },

  /**
   * Merakit Pemetaan Blind Spot, Keputusan Latih vs Kompensasi, dan Jembatan Kekuatan
   */
  _buildGrowthAreas(sortedDimensions, top1) {
    const bottomTwo = [...sortedDimensions].slice(-2).reverse(); // Terendah #1 dulu, lalu #2
    const gapTopBottom = top1.tScore - (bottomTwo[0]?.tScore || 50);

    return bottomTwo.map((dim, idx) => {
      let keputusan = "Latih ke Level Fungsional Minimum";
      let alasanKeputusan = "Skor berada pada area berkembang yang masih cukup dekat untuk ditingkatkan lewat kebiasaan terarah agar tidak menghambat tugas harian.";

      if (dim.tScore < 40 || (dim.tScore < 45 && gapTopBottom >= 20)) {
        keputusan = "Prioritaskan Kompensasi, Alat Bantu & Kolaborasi";
        alasanKeputusan = "Ranah ini jauh di bawah kekuatan puncak Anda dan berisiko cepat menguras energi. Lebih strategis menggunakan perangkat bantu atau rekan kolaborasi dibanding memaksakan penguasaan tingkat lanjut.";
      } else if (dim.tScore >= 50) {
        keputusan = "Sudah Fungsional — Optimalkan Sesuai Kebutuhan";
        alasanKeputusan = "Meskipun menempati peringkat relatif terbawah pada profil pribadi Anda, skornya tetap berada pada atau di atas rata-rata populasi sehingga tidak menjadi hambatan kritis.";
      }

      return {
        urutan: idx + 1,
        kategori: dim.kategori,
        judul_dimensi: dim.judul_dimensi,
        tScore: dim.tScore,
        level: dim.level,
        label_status: dim.label_status,
        percentile: dim.percentile,
        deskripsi_kontekstual: dim.deskripsi_kontekstual,
        profil_area_pengembangan: dim.profil_area_pengembangan,
        keputusan_pengembangan: keputusan,
        alasan_keputusan: alasanKeputusan,
        strategi_kompensasi: dim.strategi_kompensasi,
        jembatan_kekuatan_top1: `Gunakan kekuatan utama ${top1.kategori} Anda sebagai jembatan: ${top1.jembatan_kekuatan}`
      };
    });
  },

  /**
   * Merakit Blueprint Belajar & Produktivitas Personal dari Top 1 & Top 2
   */
  _buildLearningBlueprint(top1, top2) {
    const bp1 = top1.blueprint_belajar || {};
    const bp2 = top2.blueprint_belajar || {};

    const metode = [
      ...(bp1.metode_efektif || []).slice(0, 2).map(m => ({ sumber: top1.kategori, teks: m })),
      ...(bp2.metode_efektif || []).slice(0, 2).map(m => ({ sumber: top2.kategori, teks: m }))
    ];

    const pemicuKebosanan = [
      { sumber: top1.kategori, teks: bp1.pemicu_kebosanan || "-" },
      { sumber: top2.kategori, teks: bp2.pemicu_kebosanan || "-" }
    ];

    const toolkitSet = new Set([
      ...(bp1.toolkit_media || []),
      ...(bp2.toolkit_media || [])
    ]);

    return {
      basis_kombinasi: `${top1.kategori} + ${top2.kategori}`,
      metode_efektif: metode,
      pemicu_kebosanan: pemicuKebosanan,
      toolkit_rekomendasi: Array.from(toolkitSet)
    };
  },

  /**
   * Merakit Rencana Aksi 30-60-90 Hari, Pertanyaan Refleksi, dan Catatan Pendukung
   */
  _buildActionRoadmap(top1, top2, top3, bottom1) {
    const a1 = top1.rencana_aksi || {};
    const a2 = top2.rencana_aksi || {};
    const a3 = top3.rencana_aksi || {};
    const aLow = bottom1.rencana_aksi || {};

    return {
      fase_30_hari: {
        judul: "Hari 1 - 30: Eksplorasi & Quick Wins (Aktivasi Kekuatan Utama)",
        fokus: `Mengaktifkan mesin utama ${top1.kategori} dan sinergi ${top2.kategori}`,
        langkah: [
          { tag: top1.kategori, aksi: a1.hari_30 || top1.rekomendasi_pengembangan },
          { tag: top2.kategori, aksi: a2.hari_30 || top2.rekomendasi_pengembangan }
        ]
      },
      fase_60_hari: {
        judul: "Hari 31 - 60: Penguatan Sistem & Kompensasi Blind Spot",
        fokus: `Membangun sistem kompensasi untuk ${bottom1.kategori} dan memperdalam ${top2.kategori}`,
        langkah: [
          { tag: `Kompensasi ${bottom1.kategori}`, aksi: aLow.hari_60_kompensasi || bottom1.strategi_kompensasi },
          { tag: `Penguatan ${top3.kategori}`, aksi: a3.hari_30 || top3.rekomendasi_pengembangan }
        ]
      },
      fase_90_hari: {
        judul: "Hari 61 - 90: Pembuktian Nyata & Portofolio Unggulan",
        fokus: `Mewujudkan karya nyata lintas ${top1.kategori} + ${top2.kategori}`,
        langkah: [
          { tag: `Portofolio ${top1.kategori}`, aksi: a1.hari_90_portofolio || top1.rekomendasi_pengembangan },
          { tag: `Integrasi ${top2.kategori}`, aksi: a2.hari_90_portofolio || top2.rekomendasi_pengembangan }
        ]
      },
      pertanyaan_refleksi: [
        { dimensi: `Kekuatan Utama (${top1.kategori})`, pertanyaan: top1.pertanyaan_refleksi },
        { dimensi: `Sinergi Kedua (${top2.kategori})`, pertanyaan: top2.pertanyaan_refleksi },
        { dimensi: `Katalisator (${top3.kategori})`, pertanyaan: top3.pertanyaan_refleksi },
        {
          dimensi: `Area Pengembangan (${bottom1.kategori})`,
          pertanyaan: `Tugas rutin apa yang berkaitan dengan ranah ${bottom1.kategori} yang selama ini paling sering menguras energi Anda, dan alat bantu atau kolaborasi apa yang bisa meringankannya?`
        }
      ],
      catatan_pendukung: [
        { konteks: `Memaksimalkan ${top1.kategori}`, panduan: top1.catatan_pendukung },
        { konteks: `Mendukung ${top2.kategori}`, panduan: top2.catatan_pendukung },
        {
          konteks: `Menyikapi Area ${bottom1.kategori}`,
          panduan: `Hindari membandingkan mereka pada ranah ${bottom1.kategori} secara kaku. Berikan alat bantu terstruktur dan kaitkan tugas sulit dengan kekuatan utama ${top1.kategori} mereka.`
        }
      ]
    };
  },

  /**
   * Fungsi Evaluasi Utama: Menghitung RS, T-Score, dan Seluruh Ekstraksi Diagnostik Laporan v2.0
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};

    // 1. Invariance Response Check (Flag: Invalid Response pada 80 item seragam)
    const answerValues = Object.values(safeAnswers);
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues.map(v => String(v)));
    if (totalAnswered >= 80 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid Response. Jawaban terdeteksi seragam pada seluruh 80 butir soal."
      };
    }

    // 2. Inisialisasi & Kalkulasi Skor Mentah (RS) dengan Bobot Favorable & Unfavorable
    const rawScores = {};
    KS6_STANDARD_DIMENSIONS.forEach(dim => {
      rawScores[dim] = 0;
    });

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const rawAns = Number(safeAnswers[q.id]);
        const ansVal = !isNaN(rawAns) && rawAns >= 1 && rawAns <= 4 ? rawAns : 1;
        let finalItemScore = ansVal;

        if (q.type === "Unfavorable") {
          finalItemScore = 5 - ansVal; // Reverse scoring (STS=4, TS=3, S=2, SS=1)
        }

        const catKey = q.kategori;
        if (typeof rawScores[catKey] === "undefined") {
          rawScores[catKey] = 0;
        }
        rawScores[catKey] += finalItemScore;
      });
    }

    // 3. Konversi Skor Mentah ke T-Score (Mu = 25, Sigma = 5 untuk 10 item Likert 1-4)
    const MU = 25;
    const SIGMA = 5;

    const rubrikDesc = rubrikData?.rubrik_deskripsi_dimensi || {};
    const normaList = rubrikData?.norma_kategorisasi_global || [];

    const dimensionDetails = Object.entries(rawScores).map(([kategori, rs]) => {
      let tScore = Math.round(50 + 10 * ((rs - MU) / SIGMA));
      tScore = Math.max(20, Math.min(80, tScore));

      const levelObj = this._resolveNorma(tScore, normaList);
      const levelNarasi = levelObj.level_narasi || (tScore >= 55 ? "tinggi" : tScore >= 45 ? "sedang" : "rendah");
      const dimInfo = rubrikDesc[kategori] || {};
      const descPerLevel = dimInfo.deskripsi_per_level || {};
      const deskripsiKontekstual = descPerLevel[levelNarasi] || dimInfo.deskripsi_umum || "-";
      const barPercent = Math.max(8, Math.min(100, Math.round(((tScore - 20) / 60) * 100)));

      return {
        kategori,
        rs,
        tScore,
        barPercent,
        rank: 0, // Diisi setelah sorting
        level: levelObj.kategori,
        label_status: levelObj.label_status,
        percentile: levelObj.percentile,
        level_narasi: levelNarasi,
        deskripsi_kondisi: levelObj.deskripsi_kondisi,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        tagline_singkat: dimInfo.tagline_singkat || "-",
        deskripsi_kontekstual: deskripsiKontekstual,
        deskripsi_umum: deskripsiKontekstual, // Alias kompatibilitas
        karakteristik_belajar: dimInfo.karakteristik_belajar || [],
        manifestasi_nyata: dimInfo.manifestasi_nyata || "-",
        gaya_kerja_komunikasi: dimInfo.gaya_kerja_komunikasi || "-",
        ekosistem_ideal: dimInfo.ekosistem_ideal || "-",
        sisi_bayangan: dimInfo.sisi_bayangan || "-",
        peran_katalisator_top3: dimInfo.peran_katalisator_top3 || "-",
        profil_area_pengembangan: dimInfo.profil_area_pengembangan || "-",
        strategi_kompensasi: dimInfo.strategi_kompensasi || "-",
        jembatan_kekuatan: dimInfo.jembatan_kekuatan || "-",
        blueprint_belajar: dimInfo.blueprint_belajar || { metode_efektif: [], pemicu_kebosanan: "-", toolkit_media: [] },
        peringatan_ketidakcocokan: dimInfo.peringatan_ketidakcocokan || "-",
        rekomendasi_pengembangan: dimInfo.rekomendasi_pengembangan || "-",
        rencana_aksi: dimInfo.rencana_aksi || {},
        pertanyaan_refleksi: dimInfo.pertanyaan_refleksi || "-",
        catatan_pendukung: dimInfo.catatan_pendukung || "-"
      };
    });

    // 4. Sorting Dimensi Deterministik (T-Score tertinggi -> RS tertinggi -> Urutan Baku)
    const sortedDimensions = [...dimensionDetails].sort((a, b) => {
      if (b.tScore !== a.tScore) return b.tScore - a.tScore;
      if (b.rs !== a.rs) return b.rs - a.rs;
      return KS6_STANDARD_DIMENSIONS.indexOf(a.kategori) - KS6_STANDARD_DIMENSIONS.indexOf(b.kategori);
    });

    // Sematkan peringkat (Rank 1 - 8) pada seluruh objek dimensi
    sortedDimensions.forEach((dim, index) => {
      dim.rank = index + 1;
    });

    // 5. Ekstraksi Inti: Top 3 (Triad), Pendukung (Rank 4-6), & Bottom 2 (Growth Zone)
    const top1 = sortedDimensions[0];
    const top2 = sortedDimensions[1];
    const top3 = sortedDimensions[2];
    const bottom1 = sortedDimensions[sortedDimensions.length - 1];
    const bottom2 = sortedDimensions[sortedDimensions.length - 2];

    const cognitiveTriad = {
      top1: { ...top1, peran_triad: "Mesin Kognitif Utama (Primary Driver)" },
      top2: { ...top2, peran_triad: "Kekuatan Sinergi (Strategic Amplifier)" },
      top3: { ...top3, peran_triad: "Katalisator Pembeda (Distinctive Edge)" }
    };

    // 6. Ekstraksi Modul Analisa Lengkap (Bagian I s.d. IX)
    const responseQuality = this._evaluateResponseQuality(safeAnswers, rubrikData);
    const profileArchetype = this._evaluateProfileArchetype(sortedDimensions, rubrikData);
    const cognitiveClusters = this._evaluateCognitiveClusters(dimensionDetails, rubrikData);
    const careerRecommendation = this._matchCareerCombination(top1, top2, rubrikData);
    const cognitiveGap = this._evaluateCognitiveGap(top1, bottom1, rubrikData);
    const growthAreas = this._buildGrowthAreas(sortedDimensions, top1);
    const learningBlueprint = this._buildLearningBlueprint(top1, top2);
    const actionRoadmap = this._buildActionRoadmap(top1, top2, top3, bottom1);

    const crossTraitDynamics = {
      sinergi_utama: careerRecommendation,
      efek_katalisator_top3: {
        kategori: top3.kategori,
        judul_dimensi: top3.judul_dimensi,
        tScore: top3.tScore,
        narasi: `Sebagai dimensi peringkat ke-3 (T=${top3.tScore}), ${top3.kategori} berperan sebagai faktor pembeda Anda dibanding pemilik kombinasi ${top1.kategori} + ${top2.kategori} lainnya. ${top3.peran_katalisator_top3}`
      },
      kesenjangan_kognitif: cognitiveGap
    };

    const careerBlueprint = {
      ...careerRecommendation,
      peringatan_ketidakcocokan: [
        {
          dimensi: bottom1.kategori,
          tScore: bottom1.tScore,
          level: bottom1.level,
          peringatan: bottom1.peringatan_ketidakcocokan
        },
        {
          dimensi: bottom2.kategori,
          tScore: bottom2.tScore,
          level: bottom2.level,
          peringatan: bottom2.peringatan_ketidakcocokan
        }
      ]
    };

    // 7. Return Paket Lengkap untuk result.html & Rekap
    return {
      isInvalid: false,
      metadata: {
        kode_tes: rubrikData?.kode_tes || "KS6",
        nama_tes: rubrikData?.nama_tes || "APACA Multiple Intelligence Inventory (AMII)",
        versi_instrumen: rubrikData?.versi_instrumen || "KS6 - AMII Versi 2.0 (2026)",
        informasi_kognitif: rubrikData?.informasi_kognitif || "",
        panduan_membaca_norma: rubrikData?.panduan_membaca_norma || {},
        catatan_etika: rubrikData?.catatan_etika || "",
        psikolog: rubrikData?.psikolog_penanggung_jawab || { nama: "Tim Asesmen APACA", sipp: "-" }
      },
      standardOrder: KS6_STANDARD_DIMENSIONS,
      rawScores,
      dimensionDetails,
      sortedDimensions,
      responseQuality,
      profileArchetype,
      cognitiveTriad,
      cognitiveClusters,
      deepDiveStrengths: sortedDimensions.slice(0, 3),
      supportingDimensions: sortedDimensions.slice(3, 6),
      crossTraitDynamics,
      growthAreas,
      learningBlueprint,
      careerRecommendation,
      careerBlueprint,
      actionRoadmap
    };
  },

  /**
   * Mengirimkan Hasil Rekap ke Google Sheets (Struktur Payload Dipertahankan Tetap Kompatibel)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const top1 = evaluationResult.sortedDimensions[0];
    const top2 = evaluationResult.sortedDimensions[1];
    const topSummary = `Top 1: ${top1.kategori} (T=${top1.tScore}) | Top 2: ${top2.kategori} (T=${top2.tScore})`;

    const tScoreStr = evaluationResult.dimensionDetails
      .map(d => `${d.kategori}: ${d.tScore}`)
      .join(", ");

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
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: "Umum",
      kode_modul: "KS6",
      skor_mentah: "Raw Score tersimpan di log",
      standard_score: tScoreStr,
      kategori_hasil: topSummary,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data KS6 (AMII v2.0) berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS6:", error);
    }
  }
};
