import React, { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  Sparkles,
  Download,
  Play,
  Pause,
  RefreshCw,
  Clock,
  Trash2,
  FileText,
  Sliders,
  Type,
  Disc,
  Info,
  Check,
  AlertCircle
} from 'lucide-react';

interface HistoryItem {
  id: string;
  text: string;
  voiceName: string;
  style: string;
  speed: number;
  audioBase64: string;
  wavUrl: string;
  mp3Url: string | null;
  timestamp: number;
  duration: number; // in seconds
}

export default function App() {
  const [text, setText] = useState<string>(
    "Assalomu alaykum! O'zbek ovoz sun'iy intellekt xizmatiga xush kelibsiz. Bizning ilg'or tizimimiz yordamida har qanday o'zbekcha matnni tabiiy va ravon ovozga aylantirishingiz mumkin."
  );
  
  const [voiceName, setVoiceName] = useState<string>("Dilnoza");
  const [style, setStyle] = useState<string>("natural");
  const [speed, setSpeed] = useState<number>(1.0);
  
  // App statuses
  const [isSynthesizing, setIsSynthesizing] = useState<boolean>(false);
  const [isEnhancing, setIsEnhancing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // Current active track info
  const [activeTrack, setActiveTrack] = useState<{
    audioBase64: string;
    wavUrl: string;
    mp3Url: string | null;
    pcmInt16: Int16Array;
    waveform: number[];
    duration: number; // in seconds
    voiceName: string;
    style: string;
    speed: number;
    text: string;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isMp3Converting, setIsMp3Converting] = useState<boolean>(false);

  // HTML Audio node ref
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Web Audio Context & Analyser for Spectrum Visualizer
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Presets definition
  const presets = [
    {
      id: "salom",
      label: "💬 Salomlashish",
      text: "Assalomu alaykum! O'zbek ovoz sun'iy intellekt xizmatiga xush kelibsiz. Bizning ilg'or tizimimiz yordamida har qanday o'zbekcha matnni tabiiy va ravon ovozga aylantirishingiz mumkin. Bu yerda siz turli xil ovoz uslublarini tanlashingiz va tezlikni sozlashingiz mumkin."
    },
    {
      id: "yangilik",
      label: "📰 Yangiliklar",
      text: "Xayrli kun, hurmatli tinglovchilar! Bugun poytaxtimizda eng so'nggi texnologiyalar va sun'iy intellekt sohasidagi yangiliklar muhokama qilinmoqda. O'zbek tili endilikda global miqyosda raqamli ovoz texnologiyalariga to'liq integratsiya qilinmoqda."
    },
    {
      id: "sheriyat",
      label: "✨ She'riyat",
      text: "O'zbekiston, ey ona vatan, sening tuprog'ing muqaddas, havong shifobaxshdir. Quyosh nurlari ostida yashnagan bog'laring, ko'kka bo'y cho'zgan tog'laring sening ulug'vorligingdan dalolat beradi. Biz sening bag'ringda baxtiyormiz."
    },
    {
      id: "ilmiy",
      label: "🔬 Ilmiy ma'ruzalar",
      text: "Inson miyasi neyronlari faoliyati va ularning matematik modellari bugungi kunda chuqur o'rganilmoqda. Sun'iy neyron tarmoqlari inson nutqini tanib olish va uni sintez qilishda kognitiv qobiliyatlarni namoyon etadi."
    }
  ];

  // Voices configurations
  const voices = [
    { name: "Dilnoza", gender: "Ayol", desc: "Mayin va ifodali ovoz (Tavsiya etiladi!)", systemVoice: "Zephyr" },
    { name: "Madina", gender: "Ayol", desc: "Aniq va ravon ma'ruzachi ovozi.", systemVoice: "Kore" },
    { name: "Sardor", gender: "Erkak", desc: "Yoqimli, samimiy va do'stona ovoz.", systemVoice: "Puck" },
    { name: "Jasur", gender: "Erkak", desc: "Shiddatli, chuqur va vazmin ovoz.", systemVoice: "Charon" },
    { name: "Farrux", gender: "Erkak", desc: "Muloyim va iliq nutq ohangi.", systemVoice: "Fenrir" }
  ];

  // Styles
  const styles = [
    { key: "natural", label: "Tabiiy / Oddiy" },
    { key: "cheerful", label: "Xushchaqchaq" },
    { key: "calm", label: "Sokin va muloyim" },
    { key: "serious", label: "Jiddiy / Rasmiy" },
    { key: "dramatic", label: "Hayajonli / Dramatik" }
  ];

  // Load history from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('uzbek_ovoz_history_v2');
      if (stored) {
        const parsed = JSON.parse(stored) as HistoryItem[];
        // Re-construct blob URLs from base64 stored in cache
        const itemsWithUrls = parsed.map(item => {
          const binary = window.atob(item.audioBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const wavHeader = createWavHeader(bytes.byteLength, 24000, 1, 16);
          const combined = new Uint8Array(wavHeader.byteLength + bytes.byteLength);
          combined.set(new Uint8Array(wavHeader), 0);
          combined.set(bytes, wavHeader.byteLength);
          const wavBlob = new Blob([combined], { type: 'audio/wav' });
          const wavUrl = URL.createObjectURL(wavBlob);

          // Construct MP3 blob URL if available
          let mp3Url: string | null = null;
          const pcmInt16 = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
          const mp3Blob = convertPcmToMp3(pcmInt16);
          if (mp3Blob) {
            mp3Url = URL.createObjectURL(mp3Blob);
          }

          return {
            ...item,
            wavUrl,
            mp3Url
          };
        });
        setHistory(itemsWithUrls);
      }
    } catch (e) {
      console.error("History loading failed:", e);
    }
  }, []);

  // Update Audio Tempo
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed, activeTrack]);

  // Clean audio elements & contexts on unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  // Format Helper: Write String to WAV header
  function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  // Generate WAV Header
  function createWavHeader(dataLength: number, sampleRate: number = 24000, numChannels: number = 1, bitsPerSample: number = 16): ArrayBuffer {
    const buffer = new ArrayBuffer(44);
    const view = new DataView(buffer);
    
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataLength, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM - Integer
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
    view.setUint16(32, numChannels * (bitsPerSample / 8), true);
    view.setUint16(34, bitsPerSample, true);
    writeString(view, 36, 'data');
    view.setUint32(40, dataLength, true);
    
    return buffer;
  }

  // Convert Int16 PCM samples to MP3 using lamejs from CDN
  function convertPcmToMp3(pcmInt16: Int16Array): Blob | null {
    const lamejs = (window as any).lamejs;
    if (!lamejs) {
      console.warn("lamejs is not loaded from CDN yet.");
      return null;
    }
    
    try {
      // 1 channel (mono), 24000Hz, 128kbps quality
      const mp3encoder = new lamejs.Mp3Encoder(1, 24000, 128);
      const mp3Data = [];
      const sampleBlockSize = 1152;
      
      for (let i = 0; i < pcmInt16.length; i += sampleBlockSize) {
        const sampleChunk = pcmInt16.subarray(i, i + sampleBlockSize);
        const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
        if (mp3buf.length > 0) {
          mp3Data.push(new Uint8Array(mp3buf));
        }
      }
      
      const mp3buf = mp3encoder.flush();
      if (mp3buf.length > 0) {
        mp3Data.push(new Uint8Array(mp3buf));
      }
      
      return new Blob(mp3Data, { type: 'audio/mp3' });
    } catch (err) {
      console.error("MP3 compression error:", err);
      return null;
    }
  }

  // Downsample & cluster PCM data for waveform visual rendering
  function generateWaveformFromPcm(pcm: Int16Array, barCount: number = 50): number[] {
    const blockSize = Math.floor(pcm.length / barCount);
    const result: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const start = i * blockSize;
      const end = start + blockSize;
      let max = 0;
      for (let j = start; j < end; j++) {
        if (j >= pcm.length) break;
        const val = Math.abs(pcm[j]);
        if (val > max) max = val;
      }
      result.push(max);
    }
    // Normalize to range 0..100
    const maxVal = Math.max(...result, 1);
    return result.map(v => Math.max(10, (v / maxVal) * 100)); // Minimum height 10%
  }

  // Playback Control & Web Audio Visualizer start
  const handlePlayPause = () => {
    if (!audioRef.current || !activeTrack) return;

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      stopVisualizer();
    } else {
      audioRef.current.play()
        .then(() => {
          setIsPlaying(true);
          startVisualizer();
        })
        .catch(err => {
          console.error("Audio playback error:", err);
          setErrorMsg("Audio ijrosida xatolik yuz berdi. Iltimos, qayta urunib ko'ring.");
        });
    }
  };

  const startVisualizer = () => {
    if (!audioRef.current || !canvasRef.current) return;
    
    try {
      if (!audioContextRef.current) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        audioContextRef.current = new AudioContextClass();
        analyserRef.current = audioContextRef.current.createAnalyser();
        analyserRef.current.fftSize = 64; // nice wide spectral bars
        
        sourceRef.current = audioContextRef.current.createMediaElementSource(audioRef.current);
        sourceRef.current.connect(analyserRef.current);
        analyserRef.current.connect(audioContextRef.current.destination);
      }
      
      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume();
      }
      
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx || !analyserRef.current) return;
      
      const bufferLength = analyserRef.current.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      
      const draw = () => {
        if (!analyserRef.current || !canvasRef.current) return;
        animationFrameRef.current = requestAnimationFrame(draw);
        
        analyserRef.current.getByteFrequencyData(dataArray);
        
        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);
        
        // Draw elegant glowing background bars
        const barWidth = (width / bufferLength) * 1.6;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
          const percent = dataArray[i] / 255;
          const barHeight = percent * height;
          
          // Slate-800 to vibrant teal/cyan linear gradient
          const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight);
          gradient.addColorStop(0, '#0f172a'); // slate-900
          gradient.addColorStop(0.5, '#0d9488'); // teal-600
          gradient.addColorStop(1, '#06b6d4'); // cyan-500
          
          ctx.fillStyle = gradient;
          // Rounded bars effect
          ctx.fillRect(x, height - barHeight, barWidth - 4, barHeight);
          x += barWidth;
        }
      };
      
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      draw();
    } catch (e) {
      console.warn("Visualizer failed to start (interaction permission or state restriction):", e);
    }
  };

  const stopVisualizer = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  };

  // Seek audio via Soundcloud-style scrubber click
  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || !activeTrack) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const percentage = Math.max(0, Math.min(1, clickX / width));
    
    audioRef.current.currentTime = percentage * audioRef.current.duration;
    setCurrentTime(percentage * audioRef.current.duration);
  };

  // Orthography Enhancer
  const handleEnhanceText = async () => {
    if (!text.trim()) {
      setErrorMsg("Matn bo'sh bo'lishi mumkin emas!");
      return;
    }
    
    setIsEnhancing(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const response = await fetch('/api/enhance-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Matnni imlosini to'g'rilashda xatolik yuz berdi");
      }

      setText(data.text);
      setSuccessMsg("Matn muvaffaqiyatli tahrirlandi va to'g'rilandi!");
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Tahrirlashda xatolik yuz berdi.");
    } finally {
      setIsEnhancing(false);
    }
  };

  // TTS Speech Synthesis API Trigger
  const handleSynthesize = async () => {
    if (!text.trim()) {
      setErrorMsg("Sintezlash uchun matn kiriting.");
      return;
    }
    if (text.length > 1200) {
      setErrorMsg("Kiritilgan matn uzunligi 1200 belgidan oshmasligi kerak!");
      return;
    }

    setIsSynthesizing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsMp3Converting(true);

    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName,
          style,
          speed
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Ovoz sintez qilishda xatolik yuz berdi");
      }

      const base64Audio = data.audio;
      
      // Decode Base64 audio PCM standard bytes
      const binary = window.atob(base64Audio);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      // Prepend the wav header
      const wavHeader = createWavHeader(bytes.byteLength, 24000, 1, 16);
      const combined = new Uint8Array(wavHeader.byteLength + bytes.byteLength);
      combined.set(new Uint8Array(wavHeader), 0);
      combined.set(bytes, wavHeader.byteLength);

      const wavBlob = new Blob([combined], { type: 'audio/wav' });
      const wavUrl = URL.createObjectURL(wavBlob);

      // Cast bytes to Int16 for waveform and lamejs MP3 encoding
      const pcmInt16 = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
      const waveform = generateWaveformFromPcm(pcmInt16, 50);

      // Precise mathematically derived duration (bytes.byteLength / 48000)
      const durationSeconds = bytes.byteLength / 48000;

      // Convert to MP3
      const mp3Blob = convertPcmToMp3(pcmInt16);
      const mp3Url = mp3Blob ? URL.createObjectURL(mp3Blob) : null;

      const newTrack = {
        audioBase64: base64Audio,
        wavUrl,
        mp3Url,
        pcmInt16,
        waveform,
        duration: durationSeconds,
        voiceName,
        style,
        speed,
        text
      };

      setActiveTrack(newTrack);
      setIsPlaying(false);
      setCurrentTime(0);

      // Add to localStorage history
      const newHistoryItem: HistoryItem = {
        id: Math.random().toString(36).substring(2, 9),
        text: text.substring(0, 100) + (text.length > 100 ? "..." : ""),
        voiceName,
        style,
        speed,
        audioBase64: base64Audio,
        wavUrl,
        mp3Url,
        timestamp: Date.now(),
        duration: durationSeconds
      };

      const updatedHistory = [newHistoryItem, ...history.filter(h => h.text !== newHistoryItem.text)].slice(0, 6);
      setHistory(updatedHistory);
      localStorage.setItem('uzbek_ovoz_history_v2', JSON.stringify(updatedHistory));

      setSuccessMsg("Matn muvaffaqiyatli ovozga sintez qilindi!");
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Sintez jarayonida xatolik yuz berdi.");
    } finally {
      setIsSynthesizing(false);
      setIsMp3Converting(false);
    }
  };

  // Swap history item back to active player
  const handleSelectHistoryItem = (item: HistoryItem) => {
    const binary = window.atob(item.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const pcmInt16 = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
    const waveform = generateWaveformFromPcm(pcmInt16, 50);

    setActiveTrack({
      audioBase64: item.audioBase64,
      wavUrl: item.wavUrl,
      mp3Url: item.mp3Url,
      pcmInt16,
      waveform,
      duration: item.duration,
      voiceName: item.voiceName,
      style: item.style,
      speed: item.speed,
      text: item.text
    });

    // Load states back
    setText(item.text);
    setVoiceName(item.voiceName);
    setStyle(item.style);
    setSpeed(item.speed);
    
    setIsPlaying(false);
    setCurrentTime(0);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleClearHistory = () => {
    setHistory([]);
    localStorage.removeItem('uzbek_ovoz_history_v2');
  };

  const handleDeleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = history.filter(item => item.id !== id);
    setHistory(updated);
    localStorage.setItem('uzbek_ovoz_history_v2', JSON.stringify(updated));
  };

  // Audio lifecycle state tracking
  const onTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const onAudioEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    stopVisualizer();
  };

  // Format Helper: Seconds to clock
  const formatTime = (seconds: number): string => {
    if (isNaN(seconds)) return "0:00";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="flex flex-col min-h-screen w-full bg-slate-50 font-sans text-slate-900" id="root-container">
      {/* Hidden Audio element */}
      {activeTrack && (
        <audio
          ref={audioRef}
          src={activeTrack.wavUrl}
          onTimeUpdate={onTimeUpdate}
          onEnded={onAudioEnded}
          style={{ display: 'none' }}
        />
      )}

      {/* Header Interface Elements */}
      <header className="h-16 px-6 lg:px-8 border-b border-slate-200 bg-white flex items-center justify-between shrink-0" id="header">
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-teal-500/20 ring-2 ring-teal-500/10">
            <Volume2 className={`w-6 h-6 text-white ${isPlaying ? 'animate-pulse' : ''}`} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
              O'zbek Ovoz AI
              <span className="text-[10px] bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full border border-teal-200 uppercase font-bold tracking-wider">
                AI SPEECH
              </span>
            </h1>
            <p className="text-xs text-slate-400">Eng ilg'or ovoz sintezlovchi platformasi</p>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-3">
          <div className="px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200 flex items-center gap-2 text-[11px] font-medium text-slate-600">
            <div className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"></div>
            Eng so'nggi gemini-3.1-flash-tts-preview modeli
          </div>
        </div>
      </header>

      {/* Main Grid Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 w-full max-w-7xl mx-auto" id="main-content">
        
        {/* Left Side Panel: Editor & Controls */}
        <section className="col-span-1 lg:col-span-7 p-6 space-y-6 border-r border-slate-200 overflow-y-auto" id="left-panel">
          
          {/* Notifications */}
          {errorMsg && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-700 animate-fadeIn" id="error-alert">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-semibold">Xatolik:</span> {errorMsg}
              </div>
              <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-red-600 font-bold text-xs select-none cursor-pointer">Yopish</button>
            </div>
          )}

          {successMsg && (
            <div className="p-4 bg-teal-50 border border-teal-100 rounded-xl flex items-start gap-3 text-sm text-teal-800 animate-fadeIn" id="success-alert">
              <Check className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                {successMsg}
              </div>
              <button onClick={() => setSuccessMsg(null)} className="text-teal-500 hover:text-teal-700 font-bold text-xs select-none cursor-pointer">Yopish</button>
            </div>
          )}

          {/* Matn Kiritish Card */}
          <div className="bg-white p-5 border border-slate-200 rounded-2xl shadow-sm space-y-4" id="matn-kiritish-card">
            <div className="flex justify-between items-end">
              <label className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Type className="w-4 h-4 text-slate-400" />
                O'zbekcha matn kiritish
              </label>
              <span className={`text-[11px] font-mono ${text.length > 1200 ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                {text.length} / 1200 belgi
              </span>
            </div>

            <div className="relative">
              <textarea
                className="w-full h-48 p-4 bg-slate-50/50 border border-slate-200 rounded-xl shadow-inner focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 outline-none resize-none text-slate-800 leading-relaxed placeholder:text-slate-300 transition-all text-sm"
                placeholder="Matnni shu yerga yozing (o' va g' harflariga e'tibor bering...)"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1300}
                id="text-input"
              />
              
              <button
                onClick={handleEnhanceText}
                disabled={isEnhancing || !text.trim()}
                className="absolute bottom-3 right-3 flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 shadow-sm transition-all hover:border-slate-300 disabled:opacity-50 cursor-pointer active:scale-95"
                id="enhance-btn"
              >
                {isEnhancing ? (
                  <RefreshCw className="w-3.5 h-3.5 text-teal-600 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-teal-500" />
                )}
                Tahrirlash va Imlo to‘g‘rilash (Gemini 3.5-Flash)
              </button>
            </div>
            
            <p className="text-[11px] text-slate-400 italic">
              Imlo to'g'rilash o' va g' harflarini, tinish belgilarini chiroyli tekshiradi.
            </p>

            {/* Preset Chips */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tezkor andozalar (Presetlar)</span>
              <div className="flex flex-wrap gap-2" id="preset-chips-layout">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => {
                      setText(preset.text);
                      setSuccessMsg(null);
                      setErrorMsg(null);
                    }}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-full text-xs font-medium text-slate-600 hover:border-teal-400 hover:text-teal-600 hover:bg-teal-50/30 transition-all cursor-pointer active:scale-95"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sozlamalar Card */}
          <div className="bg-white p-5 border border-slate-200 rounded-2xl shadow-sm space-y-6" id="sozlamalar-card">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
              <Sliders className="w-4 h-4 text-teal-500" />
              Ovoz sozlamalari va Uslublar
            </h3>

            {/* Voice Characters Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Ovoz xarakteri</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" id="voice-selector">
                {voices.map((v) => (
                  <button
                    key={v.name}
                    onClick={() => setVoiceName(v.name)}
                    className={`p-3 rounded-xl border text-left transition-all relative cursor-pointer active:scale-[0.98] ${
                      voiceName === v.name
                        ? 'border-teal-500 bg-teal-50/20 ring-1 ring-teal-500'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{v.name}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-bold ${
                        v.gender === 'Ayol' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700'
                      }`}>{v.gender}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-normal">{v.desc}</p>
                    {voiceName === v.name && (
                      <div className="absolute right-2 bottom-2 w-1.5 h-1.5 bg-teal-500 rounded-full"></div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Nutq uslubi Style Buttons */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Nutq uslubi (Hissiyot)</label>
              <div className="flex flex-wrap gap-1.5" id="style-selector">
                {styles.map((s) => (
                  <button
                    key={s.key}
                    onClick={() => setStyle(s.key)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all active:scale-95 ${
                      style === s.key
                        ? 'bg-gradient-to-r from-teal-500 to-cyan-500 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tempo Slider */}
            <div className="space-y-3">
              <div className="flex justify-between text-[11px] font-bold uppercase text-slate-400">
                <span>Ovoz tezligi (Tempo)</span>
                <span className="text-teal-600 font-mono bg-teal-50 px-2 py-0.5 rounded border border-teal-100">{speed.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-500"
                min="0.5"
                max="2.0"
                step="0.1"
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                id="speed-slider"
              />
              <div className="flex justify-between text-[10px] text-slate-400 italic">
                <span>Sekin (0.5x)</span>
                <span>Tez (2.0x)</span>
              </div>
            </div>

            {/* Main CTA Button */}
            <button
              onClick={handleSynthesize}
              disabled={isSynthesizing}
              className="w-full py-4 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white font-bold rounded-xl shadow-lg shadow-teal-500/30 flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer text-sm tracking-wide"
              id="synthesize-btn"
            >
              {isSynthesizing ? (
                <>
                  <RefreshCw className="w-5 h-5 text-white animate-spin" />
                  SINTEZ QILINMOQDA...
                </>
              ) : (
                <>
                  <Volume2 className="w-5 h-5 text-white" />
                  MATNNI OVOZGA SINTEZ QILISH
                </>
              )}
            </button>
          </div>
        </section>

        {/* Right Side Panel: Active Audio Preview & History */}
        <section className="col-span-1 lg:col-span-5 flex flex-col h-full bg-slate-900 text-white border-l border-slate-800" id="right-panel">
          
          {/* Active Player Box */}
          <div className="p-6 flex flex-col items-center justify-center space-y-6 flex-1 text-center border-b border-slate-800/50" id="active-player-state">
            {!activeTrack ? (
              // Wait State (No Audio Generated Yet)
              <div className="space-y-6 flex flex-col items-center">
                <div className="relative w-44 h-44 rounded-full border-4 border-slate-800 flex items-center justify-center overflow-hidden bg-slate-950 shadow-2xl">
                  <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-teal-500 via-transparent to-transparent animate-pulse"></div>
                  <Disc className="w-20 h-20 text-slate-700 animate-spin" style={{ animationDuration: '8s' }} />
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-500"></span>
                    <h3 className="text-teal-400 text-xs font-bold uppercase tracking-[0.2em]">KUTISH REJIMI</h3>
                  </div>
                  <p className="text-slate-500 text-[10px] font-mono">Mono 24kHz • MP3 128kbps</p>
                  <p className="text-slate-400 text-sm max-w-xs leading-relaxed px-4">
                    Hozircha hech qanday ovoz sintez qilinmadi. Sintez qilish tugmasini bosing yoki tayyor andozalardan birini tanlab ovoz hosil qiling.
                  </p>
                </div>
              </div>
            ) : (
              // Active Player State (Audio Ready)
              <div className="w-full space-y-5">
                <div className="flex justify-between items-center bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div className="text-left">
                    <span className="text-[10px] text-teal-400 font-bold uppercase tracking-wider block">FAOL IJRO ETILMOQDA</span>
                    <span className="text-sm font-bold text-white block mt-0.5">{activeTrack.voiceName} ovozi</span>
                    <span className="text-[10px] text-slate-500 uppercase">{activeTrack.style} • {activeTrack.speed}x</span>
                  </div>
                  <span className="text-xs bg-teal-500/10 text-teal-400 border border-teal-500/25 px-2 py-1 rounded font-mono">
                    WAV + MP3
                  </span>
                </div>

                {/* SoundCloud-style Waveform Scrubber */}
                <div className="space-y-2 text-left">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">SoundCloud Waveform</label>
                  <div
                    onClick={handleScrub}
                    className="h-16 flex items-end gap-[2px] bg-slate-950/60 p-2 rounded-xl cursor-pointer select-none border border-slate-800"
                    id="waveform-scrubber"
                  >
                    {activeTrack.waveform.map((height, idx) => {
                      const totalBars = activeTrack.waveform.length;
                      const barTime = (idx / totalBars) * activeTrack.duration;
                      const isPlayed = barTime <= currentTime;

                      return (
                        <div
                          key={idx}
                          style={{ height: `${height}%` }}
                          className={`flex-1 rounded-t transition-all ${
                            isPlayed ? 'bg-gradient-to-t from-teal-500 to-cyan-400' : 'bg-slate-700 hover:bg-slate-500'
                          }`}
                        />
                      );
                    })}
                  </div>
                  
                  {/* Timeline Tracker */}
                  <div className="flex justify-between text-[11px] font-mono text-slate-400 px-1">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(activeTrack.duration)}</span>
                  </div>
                </div>

                {/* Play/Pause controls */}
                <div className="flex items-center justify-center gap-4">
                  <button
                    onClick={handlePlayPause}
                    className="w-14 h-14 rounded-full bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 flex items-center justify-center shadow-lg shadow-teal-500/25 active:scale-95 transition-all text-white cursor-pointer"
                    id="play-pause-circle-btn"
                  >
                    {isPlaying ? (
                      <Pause className="w-6 h-6 fill-white" />
                    ) : (
                      <Play className="w-6 h-6 fill-white translate-x-0.5" />
                    )}
                  </button>
                </div>

                {/* Real-time Web Audio API Spectrum Visualizer */}
                <div className="space-y-1.5 text-left">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Spektral Audio Vizualizator</span>
                  <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-800 h-16 relative">
                    <canvas
                      ref={canvasRef}
                      width={400}
                      height={64}
                      className="w-full h-full block"
                    />
                    {!isPlaying && (
                      <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-500 font-mono tracking-widest bg-slate-950/20 backdrop-blur-[1px]">
                        SPEKTR FAOL EMAS (PLAY TUGMASINI BOSING)
                      </div>
                    )}
                  </div>
                </div>

                {/* MP3 Export Section */}
                <div className="p-4 bg-slate-950/50 border border-slate-800 rounded-xl space-y-3 text-left">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-300">MP3 Audio (HD 128kbps)</h4>
                      <p className="text-[10px] text-teal-400 block mt-0.5">LameJS yordamida tezkor MP3 o'tkazish yakunlandi.</p>
                    </div>
                    <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded uppercase font-bold tracking-wider">TAYYOR</span>
                  </div>
                  
                  {activeTrack.mp3Url ? (
                    <a
                      href={activeTrack.mp3Url}
                      download={`Uzbek_Ovoz_${activeTrack.voiceName}_${Date.now()}.mp3`}
                      className="w-full py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-all active:scale-95 text-xs tracking-wider uppercase cursor-pointer"
                      id="mp3-download-link"
                    >
                      <Download className="w-4 h-4 text-white" />
                      TAYYOR MP3 YUKLASH
                    </a>
                  ) : (
                    <div className="text-[10px] text-red-400 flex items-center gap-1.5 bg-red-950/20 p-2 rounded border border-red-900/30">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      LameJS kutubxonasi yuklanmaganligi sababli MP3 yuklash hozircha imkonsiz.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Sintez Tarixi */}
          <div className="p-6 space-y-4 bg-slate-900/80 border-t border-slate-800/80">
            <div className="flex justify-between items-center">
              <h4 className="text-slate-400 text-[11px] font-bold uppercase tracking-widest flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                Sintez Tarixi
              </h4>
              {history.length > 0 && (
                <button
                  onClick={handleClearHistory}
                  className="text-slate-500 hover:text-slate-300 text-[10px] font-medium underline flex items-center gap-1 cursor-pointer"
                  id="clear-history-btn"
                >
                  <Trash2 className="w-3 h-3" />
                  Tarixni tozalash
                </button>
              )}
            </div>

            <div className="space-y-2 overflow-y-auto max-h-[180px] pr-1 scrollbar-thin" id="history-list">
              {history.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-center border border-dashed border-slate-800 rounded-xl">
                  <FileText className="w-8 h-8 text-slate-700 mb-2" />
                  <p className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">Hali ovozlar sintez qilinmadi</p>
                  <p className="text-[10px] text-slate-600 mt-1">Siz yaratgan ovozlar shu yerda saqlanadi.</p>
                </div>
              ) : (
                history.map((item) => {
                  const isCurrentActive = activeTrack && activeTrack.audioBase64 === item.audioBase64;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectHistoryItem(item)}
                      className={`p-3 bg-slate-800/30 border rounded-lg flex items-center gap-3 cursor-pointer group hover:bg-slate-800 transition-colors ${
                        isCurrentActive ? 'border-teal-500/50 bg-teal-950/10' : 'border-slate-800'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded flex items-center justify-center transition-transform group-hover:scale-110 ${
                        isCurrentActive ? 'bg-teal-500 text-white' : 'bg-slate-800 text-slate-400'
                      }`}>
                        {isCurrentActive && isPlaying ? (
                          <Pause className="w-4 h-4 fill-white" />
                        ) : (
                          <Play className="w-4 h-4 fill-current translate-x-0.5" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-white font-medium truncate leading-tight">
                          {item.voiceName} • {item.text}
                        </p>
                        <p className="text-[9px] text-slate-500 mt-0.5 font-mono">
                          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {formatTime(item.duration)}
                        </p>
                      </div>
                      
                      <button
                        onClick={(e) => handleDeleteHistoryItem(item.id, e)}
                        className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity p-1 cursor-pointer"
                        title="Tarixdan o'chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

      </main>

      {/* Footer Copyrights */}
      <footer className="h-12 bg-white border-t border-slate-200 px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between shrink-0 text-[10px] text-slate-400 uppercase tracking-wider font-medium gap-2 py-2 sm:py-0" id="footer">
        <div>© 2026 O'zbek Ovoz AI. Barcha huquqlar himoyalangan.</div>
        <div className="flex items-center gap-4">
          <span>Sintez va audio vizualizatsiya to'liq browserda va serverda xavfsiz boshqariladi.</span>
          <span className="hidden sm:inline h-3 w-px bg-slate-200"></span>
          <span className="hidden sm:inline">Toshkent, O'zbekiston</span>
        </div>
      </footer>
    </div>
  );
}
