/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU4: APACA Personality Preference Indicator (PPI)
   Modul Penilaian MBTI, Kalkulasi PCI, & Sintesis Diagnostik Dinamis
   Terkait Eksklusif dengan Kontrak Data rubrik.json v2 (Full Consultation)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU4_Scoring = {
  /**
   * Mengevaluasi jawaban peserta dan menghasilkan objek laporan lengkap:
   * 1. Validasi integritas pengisian (Careless Responding & Kelengkapan).
   * 2. Akumulasi skor 8 kutub (E, I, S, N, T, F, J, P) & penetapan kode 4 huruf.
   * 3. Kalkulasi Preference Clarity Index (PCI %) + ekstraksi narasi perilaku dinamis dari rubrik.json.
   * 4. Analisis Sumbu Jangkar Utama (Core Anchor) vs. Zona Adaptasi Alami (Adaptive Zone).
   * 5. Sintesis Ringkasan Eksekutif Personal berbasis kombinasi skor unik peserta.
   * 6. Normalisasi penuh seluruh blok konsultasi dari rubrik.json (anti-undefined).
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !Array.isArray(soalData.questions)) {
      return {
        isInvalid: true,
        reasonCode: "MISSING_QUESTIONS",
        message: "Data master butir soal KU4 tidak ditemukan."
      };
    }

    const safeAnswers = (answers && typeof answers === "object") ? answers : {};
    const answerValues = Object.values(safeAnswers).filter(v => v === "A" || v === "B");
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues);

    // 1A. Cek Jawaban Kosong / Sesi Kadaluarsa
    if (totalAnswered === 0) {
      return {
        isInvalid: true,
        reasonCode: "EMPTY_ANSWERS",
        message: "Data jawaban asesmen tidak ditemukan atau sesi telah berakhir. Silakan ulangi pengisian tes dari halaman portal."
      };
    }

    // 1B. Careless Responding Check (60 soal dijawab seragam A semua atau B semua)
    if (totalAnswered >= 60 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        reasonCode: "CARELESS_RESPONDING",
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 60 butir soal sehingga profil psikologis tidak dapat dipetakan secara valid)."
      };
    }

    const counts = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 };
    const questionMap = new Map(soalData.questions.map(q => [Number(q.id), q]));

    // 2. Akumulasi Poin berdasarkan Pilihan Opsi A atau B (60 Butir)
    for (let i = 1; i <= 60; i++) {
      const userChoice = safeAnswers[i] || safeAnswers[String(i)];
      const qObj = questionMap.get(i);

      if (qObj && userChoice && Array.isArray(qObj.options)) {
        const selectedOpt = qObj.options.find(opt => opt.code === userChoice);
        if (selectedOpt && selectedOpt.pole && Object.prototype.hasOwnProperty.call(counts, selectedOpt.pole)) {
          counts[selectedOpt.pole] += 1;
        }
      }
    }

    // 3. Penentuan Kutub Pemenang per Dikotomi
    const poleE_I = counts.E >= counts.I ? "E" : "I";
    const poleS_N = counts.S >= counts.N ? "S" : "N";
    const poleT_F = counts.T >= counts.F ? "T" : "F";
    const poleJ_P = counts.J >= counts.P ? "J" : "P";

    const mbtiCode = `${poleE_I}${poleS_N}${poleT_F}${poleJ_P}`;

    // Helper: Ambil metadata kategori PCI dari rubrik.json
    const pciKategoriList = Array.isArray(rubrikData?.pci_kategorisasi) ? rubrikData.pci_kategorisasi : [];
    const getPciMeta = (categoryName) => {
      const found = pciKategoriList.find(item => item.kategori === categoryName);
      return {
        label: found?.label || categoryName,
        deskripsi: found?.deskripsi || "",
        implikasiPerilaku: found?.implikasi_perilaku || ""
      };
    };

    // Helper: Kalkulasi dan sintesis narasi per dikotomi
    const dikotomiInfoRoot = rubrikData?.dikotomi_info || {};
    const calcDichotomy = (dichKey, cntA, cntB, poleA, poleB) => {
      const totalPair = cntA + cntB;
      const denom = totalPair > 0 ? totalPair : 15;
      const diff = Math.abs(cntA - cntB);

      const pciVal = Math.round((diff / denom) * 100);
      const pctA = Math.round((cntA / denom) * 100);
      const pctB = 100 - pctA;

      const isAWinner = cntA >= cntB;
      const winner = isAWinner ? poleA : poleB;
      const loser = isAWinner ? poleB : poleA;
      const winnerCount = isAWinner ? cntA : cntB;
      const loserCount = isAWinner ? cntB : cntA;
      const winnerPct = isAWinner ? pctA : pctB;
      const loserPct = isAWinner ? pctB : pctA;

      let category = "Slight";
      if (pciVal >= 76) category = "Very Clear";
      else if (pciVal >= 51) category = "Clear";
      else if (pciVal >= 26) category = "Moderate";

      const pciMeta = getPciMeta(category);
      const dInfo = dikotomiInfoRoot[dichKey] || {};
      const poleAInfo = dInfo[poleA] || {};
      const poleBInfo = dInfo[poleB] || {};
      const winnerInfo = isAWinner ? poleAInfo : poleBInfo;
      const loserInfo = isAWinner ? poleBInfo : poleAInfo;

      const dimensiNama = dInfo.nama || `${poleA} vs ${poleB}`;
      const leftLabel = poleAInfo.label || poleA;
      const rightLabel = poleBInfo.label || poleB;
      const winnerLabel = winnerInfo.label || winner;
      const loserLabel = loserInfo.label || loser;
      const winnerInti = winnerInfo.inti || "";

      // Pilih penjelasan perilaku tinggi (PCI >= 51%) vs adaptif (PCI <= 50%)
      const perilakuSpesifik = pciVal >= 51
        ? (winnerInfo.perilaku_tinggi || winnerInti)
        : (winnerInfo.perilaku_adaptif || winnerInti);

      const narasiDinamis = `Pada dimensi ${dimensiNama}, Anda menunjukkan kecenderungan ke arah ${winnerLabel} (${winnerCount} dari ${denom} butir, atau ${winnerPct}% berbanding ${loserPct}%) dengan tingkat kejelasan ${pciMeta.label} (PCI ${pciVal}%). ${winnerInti} Dalam keseharian, hal ini terlihat dari pola perilaku Anda yang ${this._lowercaseFirst(perilakuSpesifik)}`;

      return {
        key: dichKey,
        dimensiNama,
        leftLabel,
        rightLabel,
        winner,
        loser,
        winnerLabel,
        loserLabel,
        cntA,
        cntB,
        pctA,
        pctB,
        winnerCount,
        loserCount,
        winnerPct,
        loserPct,
        pciVal,
        category,
        pciLabel: pciMeta.label,
        pciDeskripsi: pciMeta.deskripsi,
        implikasiPerilaku: pciMeta.implikasiPerilaku,
        winnerInti,
        perilakuSpesifik,
        narasiDinamis
      };
    };

    const dichotomies = {
      E_vs_I: calcDichotomy("E_vs_I", counts.E, counts.I, "E", "I"),
      S_vs_N: calcDichotomy("S_vs_N", counts.S, counts.N, "S", "N"),
      T_vs_F: calcDichotomy("T_vs_F", counts.T, counts.F, "T", "F"),
      J_vs_P: calcDichotomy("J_vs_P", counts.J, counts.P, "J", "P")
    };

    // 4. Ekstraksi & Normalisasi Profil Lengkap dari rubrik.json
    const tipeList = rubrikData?.tipe_kepribadian || {};
    const rawProfile = tipeList[mbtiCode] || {};
    const profileDetail = this._normalizeProfile(mbtiCode, rawProfile);

    // 5. Sintesis Diagnostik Dinamis (Sumbu Jangkar, Zona Adaptif, & Ringkasan Eksekutif)
    const profilDinamis = this._buildDynamicSynthesis(mbtiCode, dichotomies, profileDetail);

    // 6. Metadata Rubrik & Panduan Interpretasi Etik
    const panduan = rubrikData?.panduan_interpretasi || {};
    const psikolog = rubrikData?.psikolog_penanggung_jawab || {};

    const rubrikMeta = {
      kodeTes: rubrikData?.kode_tes || "KU4",
      namaTes: rubrikData?.nama_tes || "APACA Personality Preference Indicator (PPI)",
      informasiUmum: rubrikData?.informasi_umum || "",
      psikolog: {
        nama: psikolog.nama || "Tim Asesmen APACA",
        sipp: psikolog.sipp || "-"
      },
      panduanInterpretasi: {
        validitasAsesmen: panduan.validitas_asesmen || "",
        potensiBlindSpot: panduan.potensi_blind_spot || "",
        saranPenggunaan: panduan.saran_penggunaan || ""
      }
    };

    const validitas = {
      isValid: true,
      totalAnswered,
      totalSoal: 60,
      statusLabel: totalAnswered >= 60
        ? "VALID & LENGKAP (60/60 Butir Terjawab)"
        : `VALID PARSIAL (${totalAnswered}/60 Butir Terjawab)`,
      keterangan: rubrikMeta.panduanInterpretasi.validitasAsesmen
    };

    return {
      isInvalid: false,
      mbtiCode,
      counts,
      dichotomies,
      profileDetail,
      profilDinamis,
      rubrikMeta,
      validitas
    };
  },

  /**
   * Merakit analisis personal berdasarkan distribusi skor PCI peserta
   */
  _buildDynamicSynthesis(mbtiCode, dichotomies, profileDetail) {
    const orderedList = [
      dichotomies.E_vs_I,
      dichotomies.S_vs_N,
      dichotomies.T_vs_F,
      dichotomies.J_vs_P
    ];

    // Urutkan dari PCI tertinggi ke terendah (stabil pada urutan asli jika seri)
    const sortedByPci = [...orderedList].sort((a, b) => b.pciVal - a.pciVal);
    const anchor = sortedByPci[0];
    const coAnchors = sortedByPci.filter(d => d.pciVal === anchor.pciVal && d.key !== anchor.key);
    const adaptive = sortedByPci[sortedByPci.length - 1];

    const rataRataPci = Math.round(
      orderedList.reduce((acc, item) => acc + item.pciVal, 0) / orderedList.length
    );

    let tingkatKetajamanProfil = "Profil Terarah & Konsisten";
    if (rataRataPci >= 70) tingkatKetajamanProfil = "Profil Sangat Terdiferensiasi (Tajam)";
    else if (rataRataPci < 45) tingkatKetajamanProfil = "Profil Lentur & Situasional (Adaptif)";

    const coAnchorNote = coAnchors.length > 0
      ? ` (bersama dimensi ${coAnchors.map(c => c.winnerLabel).join(" & ")} pada skor yang sama)`
      : "";

    const sumbuJangkar = {
      key: anchor.key,
      dimensiNama: anchor.dimensiNama,
      winner: anchor.winner,
      winnerLabel: anchor.winnerLabel,
      pciVal: anchor.pciVal,
      category: anchor.category,
      pciLabel: anchor.pciLabel,
      judul: `Sumbu Jangkar Utama: ${anchor.winnerLabel} (PCI ${anchor.pciVal}%)`,
      narasi: `Dimensi ${anchor.winnerLabel}${coAnchorNote} merupakan pilar karakter paling konsisten dalam diri Anda (${anchor.category}). ${anchor.implikasiPerilaku} Ketika dihadapkan pada situasi penuh tekanan atau keputusan krusial, kecenderungan ini akan menjadi kemudi otomatis yang paling sulit Anda kompromikan.`
    };

    const adaptiveNuance = adaptive.pciVal <= 25
      ? `Karena skor kejelasannya berada di zona tipis (${adaptive.pciVal}%), Anda memiliki keluwesan alami untuk beroperasi di kedua kutub secara situasional—mampu meminjam gaya ${adaptive.loserLabel} saat lingkungan menuntutnya tanpa kehilangan jati diri.`
      : `Meskipun tetap condong ke arah ${adaptive.winnerLabel} (PCI ${adaptive.pciVal}%), dimensi ini merupakan area paling lentur dalam profil Anda sehingga Anda relatif mudah beradaptasi saat berkolaborasi dengan rekan berpreferensi ${adaptive.loserLabel}.`;

    const zonaAdaptif = {
      key: adaptive.key,
      dimensiNama: adaptive.dimensiNama,
      winner: adaptive.winner,
      loser: adaptive.loser,
      winnerLabel: adaptive.winnerLabel,
      loserLabel: adaptive.loserLabel,
      pciVal: adaptive.pciVal,
      category: adaptive.category,
      pciLabel: adaptive.pciLabel,
      judul: `Zona Adaptasi Alami: Spektrum ${adaptive.winner} ↔ ${adaptive.loser} (PCI ${adaptive.pciVal}%)`,
      narasi: adaptiveNuance
    };

    const domCog = profileDetail.fungsi_kognitif.dominan;
    const auxCog = profileDetail.fungsi_kognitif.pendukung;

    const ringkasanEksekutifPersonal = [
      `Secara keseluruhan, pola respons Anda membentuk konfigurasi kepribadian ${mbtiCode} (${profileDetail.julukan}) dalam kluster ${profileDetail.kluster}, dengan indeks ketajaman profil rata-rata ${rataRataPci}% (${tingkatKetajamanProfil}). Mesin mental utama Anda digerakkan oleh kombinasi fungsi kognitif ${domCog.nama} sebagai kemudi utama dan ${auxCog.nama} sebagai penyeimbang keputusan.`,
      `Keunikan profil pribadi Anda terletak pada kontras antara ${anchor.winnerLabel} (PCI ${anchor.pciVal}% — ${anchor.category}) sebagai jangkar karakter terkuat Anda, dengan dimensi ${adaptive.winnerLabel} (PCI ${adaptive.pciVal}% — ${adaptive.category}) sebagai ruang fleksibilitas. Artinya, meskipun Anda membawa seluruh kekuatan inti seorang ${mbtiCode}, cara Anda mengekspresikannya di lapangan akan sangat diwarnai oleh keteguhan pada kutub ${anchor.winner} sekaligus keluwesan Anda dalam menjembatani spektrum ${adaptive.winner}–${adaptive.loser}.`
    ];

    return {
      rataRataPci,
      tingkatKetajamanProfil,
      sumbuJangkar,
      zonaAdaptif,
      ringkasanEksekutifPersonal
    };
  },

  /**
   * Memastikan seluruh properti profil dari rubrik.json tersedia dengan struktur aman
   */
  _normalizeProfile(mbtiCode, raw) {
    const fc = raw.fungsi_kognitif || {};
    const ds = raw.dinamika_stres || {};
    const ek = raw.ekosistem_kerja || {};
    const di = raw.dinamika_interpersonal || {};
    const pd = raw.pengembangan_diri || {};

    const normCog = (slot, fallbackKode, fallbackNama) => ({
      kode: slot?.kode || fallbackKode,
      nama: slot?.nama || fallbackNama,
      penjelasan: slot?.penjelasan || "-"
    });

    return {
      kode: raw.kode || mbtiCode,
      julukan: raw.julukan || "Profil Kepribadian APACA PPI",
      kluster: raw.kluster || "Umum",
      motto_inti: raw.motto_inti || "-",
      ringkasan_karakter: raw.ringkasan_karakter || "Profil kepribadian berbasis pemetaan empat dikotomi psikologis Jungian.",
      fungsi_kognitif: {
        dominan: normCog(fc.dominan, "Dom", "Fungsi Dominan"),
        pendukung: normCog(fc.pendukung, "Aux", "Fungsi Pendukung"),
        tersier: normCog(fc.tersier, "Ter", "Fungsi Tersier"),
        inferior: normCog(fc.inferior, "Inf", "Fungsi Inferior")
      },
      kekuatan_utama: Array.isArray(raw.kekuatan_utama)
        ? raw.kekuatan_utama.map(item =>
            typeof item === "string"
              ? { judul: item, deskripsi: "-", momen_bersinar: "-" }
              : {
                  judul: item.judul || "-",
                  deskripsi: item.deskripsi || "-",
                  momen_bersinar: item.momen_bersinar || "-"
                }
          )
        : [],
      kelemahan_utama: Array.isArray(raw.kelemahan_utama)
        ? raw.kelemahan_utama.map(item =>
            typeof item === "string"
              ? { judul: item, jebakan_bawah_sadar: "-", cara_menetralkan: "-" }
              : {
                  judul: item.judul || "-",
                  jebakan_bawah_sadar: item.jebakan_bawah_sadar || "-",
                  cara_menetralkan: item.cara_menetralkan || "-"
                }
          )
        : [],
      dinamika_stres: {
        pemicu: Array.isArray(ds.pemicu) ? ds.pemicu : [],
        reaksi_grip_mode: ds.reaksi_grip_mode || "-",
        protokol_pemulihan: Array.isArray(ds.protokol_pemulihan) ? ds.protokol_pemulihan : []
      },
      ekosistem_kerja: {
        gaya_belajar_pemrosesan: ek.gaya_belajar_pemrosesan || "-",
        sebagai_pemimpin: ek.sebagai_pemimpin || "-",
        sebagai_anggota_tim: ek.sebagai_anggota_tim || "-",
        lingkungan_ideal: ek.lingkungan_ideal || "-",
        lingkungan_toxic: ek.lingkungan_toxic || "-",
        potensi_karir: Array.isArray(ek.potensi_karir)
          ? ek.potensi_karir.map(k =>
              typeof k === "string"
                ? { kluster_bidang: "Rekomendasi Peran", contoh_peran: [k], alasan_kecocokan: "-" }
                : {
                    kluster_bidang: k.kluster_bidang || "Bidang Karir",
                    contoh_peran: Array.isArray(k.contoh_peran) ? k.contoh_peran : [],
                    alasan_kecocokan: k.alasan_kecocokan || "-"
                  }
            )
          : []
      },
      dinamika_interpersonal: {
        gaya_komunikasi: di.gaya_komunikasi || "-",
        cara_meyakinkan_tipe_ini: di.cara_meyakinkan_tipe_ini || "-",
        gaya_relasi_emosional: di.gaya_relasi_emosional || "-",
        pola_konflik_dan_solusi: di.pola_konflik_dan_solusi || "-"
      },
      pengembangan_diri: {
        tema_pertumbuhan_utama: pd.tema_pertumbuhan_utama || "-",
        rencana_aksi_30_hari: Array.isArray(pd.rencana_aksi_30_hari) ? pd.rencana_aksi_30_hari : [],
        pertanyaan_refleksi: Array.isArray(pd.pertanyaan_refleksi) ? pd.pertanyaan_refleksi : []
      }
    };
  },

  _lowercaseFirst(str) {
    if (!str || typeof str !== "string") return "";
    return str.charAt(0).toLowerCase() + str.slice(1);
  },

  /**
   * Mengirimkan Hasil Rekap KU4 ke Google Apps Script
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const c = evaluationResult.counts;
    const d = evaluationResult.dichotomies;
    const countStr = `E:${c.E}, I:${c.I}, S:${c.S}, N:${c.N}, T:${c.T}, F:${c.F}, J:${c.J}, P:${c.P}`;
    const pciStr = `PCI[E/I:${d.E_vs_I.pciVal}%, S/N:${d.S_vs_N.pciVal}%, T/F:${d.T_vs_F.pciVal}%, J/P:${d.J_vs_P.pciVal}%]`;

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
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KU4",
      skor_mentah: `Tipe MBTI: ${evaluationResult.mbtiCode} (${evaluationResult.profileDetail.julukan})`,
      standard_score: `Hitung Skor: (${countStr}) | ${pciStr}`,
      kategori_hasil: `Kluster: ${evaluationResult.profileDetail.kluster} | Jangkar: ${evaluationResult.profilDinamis.sumbuJangkar.winnerLabel}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU4: Data PPI MBTI berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU4:", error);
    }
  }
};
