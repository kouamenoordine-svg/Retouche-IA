
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { 
  Eraser, 
  Image as ImageIcon, 
  Type, 
  Layers, 
  Download, 
  Sparkles, 
  Undo2, 
  Redo2, 
  Plus, 
  Trash2,
  ChevronRight,
  ChevronLeft,
  Layout,
  Upload,
  GripVertical,
  MousePointer2,
  RotateCcw,
  Search,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Maximize,
  AlignJustify,
  Circle,
  Square,
  Minus,
  MessageSquarePlus,
  Wand2
} from 'lucide-react';
import { Layer, LayerType } from './types';
import { editImageWithAI, generateCreativeSlogans } from './geminiService';
import { toPng } from 'html-to-image';

interface GuideLine {
  type: 'h' | 'v';
  pos: number; // position in percentage
}

const App: React.FC = () => {
  const [layers, setLayers] = useState<Layer[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTool, setActiveTool] = useState<'edit' | 'text' | 'background' | 'layers'>('edit');
  const [aiPrompt, setAiPrompt] = useState("");
  const [brushSize, setBrushSize] = useState(40);
  const [draggedItemIndex, setDraggedItemIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(0.8);
  const [showSidebars, setShowSidebars] = useState(true);
  
  // History state
  const [history, setHistory] = useState<Layer[][]>([[]]);
  const [historyIndex, setHistoryIndex] = useState(0);

  // Slogan Generation State
  const [sloganContext, setSloganContext] = useState("");
  const [suggestedSlogans, setSuggestedSlogans] = useState<string[]>([]);
  
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 450, height: 600 });
  
  const [isDraggingLayer, setIsDraggingLayer] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [activeGuides, setActiveGuides] = useState<GuideLine[]>([]);

  const [isManualSelection, setIsManualSelection] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const SNAP_THRESHOLD = 2;

  // History Helper
  const pushToHistory = useCallback((newLayers: Layer[]) => {
    setHistory(prev => {
      const newHistory = prev.slice(0, historyIndex + 1);
      return [...newHistory, newLayers];
    });
    setHistoryIndex(prev => prev + 1);
  }, [historyIndex]);

  const undo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setLayers(history[newIndex]);
      setSelectedLayerId(null);
    }
  };

  const redo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setLayers(history[newIndex]);
      setSelectedLayerId(null);
    }
  };

  const addLayer = useCallback((layer: Layer) => {
    const newLayers = [...layers, layer];
    setLayers(newLayers);
    pushToHistory(newLayers);
    setSelectedLayerId(layer.id);
  }, [layers, pushToHistory]);

  const fitToScreen = useCallback(() => {
    if (!workspaceRef.current) return;
    const padding = 80;
    const workspaceWidth = workspaceRef.current.clientWidth - padding;
    const workspaceHeight = workspaceRef.current.clientHeight - padding;
    
    const scaleX = workspaceWidth / canvasDimensions.width;
    const scaleY = workspaceHeight / canvasDimensions.height;
    
    const newZoom = Math.min(scaleX, scaleY, 1.2);
    setZoom(newZoom);
  }, [canvasDimensions]);

  useEffect(() => {
    if (layers.length > 0) {
      const timer = setTimeout(fitToScreen, 100);
      return () => clearTimeout(timer);
    }
  }, [showSidebars, layers.length, fitToScreen]);

  useEffect(() => {
    if (isManualSelection && maskCanvasRef.current) {
      const canvas = maskCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [isManualSelection]);

  const updateCanvasFromImage = (src: string) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 800;
      const maxHeight = 800;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      const ratio = w / h;
      if (w > maxWidth) {
        w = maxWidth;
        h = w / ratio;
      }
      if (h > maxHeight) {
        h = maxHeight;
        w = h * ratio;
      }
      setCanvasDimensions({ width: w, height: h });
    };
    img.src = src;
  };

  const handleLayerMouseDown = (e: React.MouseEvent, layer: Layer) => {
    if (isManualSelection) return;
    e.stopPropagation();
    setSelectedLayerId(layer.id);
    setIsDraggingLayer(true);
    
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      const mouseX = (e.clientX - rect.left) / zoom;
      const mouseY = (e.clientY - rect.top) / zoom;
      const layerPX = (layer.x * canvasDimensions.width) / 100;
      const layerPY = (layer.y * canvasDimensions.height) / 100;
      setDragOffset({ x: mouseX - layerPX, y: mouseY - layerPY });
    }
  };

  const handleGlobalMouseMove = (e: MouseEvent) => {
    if (!isDraggingLayer || !selectedLayerId || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    let mouseX = (e.clientX - rect.left) / zoom;
    let mouseY = (e.clientY - rect.top) / zoom;

    let newX = ((mouseX - dragOffset.x) / canvasDimensions.width) * 100;
    let newY = ((mouseY - dragOffset.y) / canvasDimensions.height) * 100;

    const guides: GuideLine[] = [];
    const snapPoints = [0, 25, 50, 75, 100];
    
    snapPoints.forEach(p => {
      if (Math.abs(newX - p) < SNAP_THRESHOLD) {
        newX = p;
        guides.push({ type: 'v', pos: p });
      }
      if (Math.abs(newY - p) < SNAP_THRESHOLD) {
        newY = p;
        guides.push({ type: 'h', pos: p });
      }
    });

    layers.forEach(l => {
      if (l.id !== selectedLayerId) {
        if (Math.abs(newX - l.x) < SNAP_THRESHOLD) {
          newX = l.x;
          guides.push({ type: 'v', pos: l.x });
        }
        if (Math.abs(newY - l.y) < SNAP_THRESHOLD) {
          newY = l.y;
          guides.push({ type: 'h', pos: l.y });
        }
      }
    });

    setActiveGuides(guides);
    updateLayer(selectedLayerId, { x: newX, y: newY }, false); // Do not push history during drag
  };

  const handleGlobalMouseUp = () => {
    if (isDraggingLayer) {
      setIsDraggingLayer(false);
      setActiveGuides([]);
      pushToHistory(layers); // Save state when drag finished
    }
  };

  useEffect(() => {
    if (isDraggingLayer) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isDraggingLayer, selectedLayerId, dragOffset, zoom, layers, canvasDimensions, handleGlobalMouseUp]);

  const handleBaseImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        updateCanvasFromImage(content);
        const hasBase = layers.some(l => l.type === 'base');
        let newLayers;
        if (hasBase) {
           newLayers = layers.map(l => l.type === 'base' ? { ...l, content } : l);
        } else {
           newLayers = [...layers, {
            id: `base-${Date.now()}`,
            type: 'base',
            content,
            x: 50,
            y: 50,
            width: 100,
            height: 100,
            opacity: 1
          }];
        }
        setLayers(newLayers);
        pushToHistory(newLayers);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        addLayer({
          id: `logo-${Date.now()}`,
          type: 'logo',
          content,
          x: 50,
          y: 50,
          width: 20,
          opacity: 1,
          bgShape: 'none',
          padding: 0,
          borderRadius: 0,
          borderWidth: 0,
          borderColor: '#FFFFFF'
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveLogoBg = async () => {
    if (!selectedLayerId) return;
    const layer = layers.find(l => l.id === selectedLayerId);
    if (!layer || layer.type !== 'logo') return;

    setLoading(true);
    const result = await editImageWithAI(layer.content, "Supprime complètement l'arrière-plan de ce logo pour qu'il soit sur un fond blanc pur ou transparent. Ne garde que le logo principal.");
    if (result) {
      const newLayers = layers.map(l => l.id === selectedLayerId ? { ...l, content: result } : l);
      setLayers(newLayers);
      pushToHistory(newLayers);
    }
    setLoading(false);
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isManualSelection) return;
    setIsDrawing(true);
    draw(e);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
    if (maskCanvasRef.current) {
      const ctx = maskCanvasRef.current.getContext('2d');
      ctx?.beginPath();
    }
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !maskCanvasRef.current) return;
    const canvas = maskCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = (('touches' in e) ? e.touches[0].clientX : (e as React.MouseEvent).clientX) - rect.left;
    const y = (('touches' in e) ? e.touches[0].clientY : (e as React.MouseEvent).clientY) - rect.top;
    const adjustedX = x / zoom;
    const adjustedY = y / zoom;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)'; 
    ctx.lineTo(adjustedX, adjustedY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(adjustedX, adjustedY);
  };

  const clearMask = () => {
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleGenerateSlogans = async () => {
    setLoading(true);
    const baseLayer = layers.find(l => l.type === 'base');
    const baseImg = baseLayer?.content;
    const slogans = await generateCreativeSlogans(sloganContext, baseImg);
    setSuggestedSlogans(slogans);
    setLoading(false);
  };

  const addSloganToCanvas = (text: string) => {
    addLayer({
      id: `text-${Date.now()}`,
      type: 'text',
      content: text,
      x: 50,
      y: 20,
      fontSize: 32,
      fontFamily: 'Playfair Display',
      color: '#FFFFFF',
      opacity: 1
    });
  };

  const applyAIEdit = async (mode: 'magic-erase' | 'replace-bg') => {
    const baseLayer = layers.find(l => l.type === 'base');
    if (!baseLayer) return;
    setLoading(true);
    let instruction = mode === 'magic-erase' 
      ? (isManualSelection ? "Effacer précisément la zone marquée." : `Effacer ${aiPrompt} de l'image de manière invisible.`)
      : `Remplacer l'arrière-plan complet par : ${aiPrompt}. Garder le sujet principal.`;

    const ratio = canvasDimensions.width / canvasDimensions.height;
    let geminiRatio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9" = "3:4";
    if (Math.abs(ratio - 1) < 0.1) geminiRatio = "1:1";
    else if (Math.abs(ratio - 0.75) < 0.1) geminiRatio = "3:4";
    else if (Math.abs(ratio - 1.33) < 0.1) geminiRatio = "4:3";
    else if (Math.abs(ratio - 0.56) < 0.1) geminiRatio = "9:16";
    else if (Math.abs(ratio - 1.77) < 0.1) geminiRatio = "16:9";

    if (isManualSelection && maskCanvasRef.current && canvasRef.current) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvasDimensions.width; tempCanvas.height = canvasDimensions.height;
        const tctx = tempCanvas.getContext('2d');
        if (tctx) {
            const baseImg = new Image();
            baseImg.src = baseLayer.content;
            await new Promise(r => baseImg.onload = r);
            tctx.drawImage(baseImg, 0, 0, canvasDimensions.width, canvasDimensions.height);
            tctx.drawImage(maskCanvasRef.current, 0, 0);
            const imageWithMask = tempCanvas.toDataURL('image/png');
            const result = await editImageWithAI(imageWithMask, instruction, geminiRatio);
            if (result) {
              const newLayers = layers.map(l => l.id === baseLayer.id ? { ...l, content: result } : l);
              setLayers(newLayers);
              pushToHistory(newLayers);
              clearMask(); setIsManualSelection(false);
            }
        }
    } else {
        const result = await editImageWithAI(baseLayer.content, instruction, geminiRatio);
        if (result) {
          const newLayers = layers.map(l => l.id === baseLayer.id ? { ...l, content: result } : l);
          setLayers(newLayers);
          pushToHistory(newLayers);
          setAiPrompt("");
        }
    }
    setLoading(false);
  };

  const handleDownload = async () => {
    if (canvasRef.current === null) return;
    setLoading(true);
    setSelectedLayerId(null);
    const originalZoom = zoom;
    setZoom(1);
    try {
      await new Promise(resolve => setTimeout(resolve, 400));
      const dataUrl = await toPng(canvasRef.current, { 
        pixelRatio: 3, 
        quality: 1.0, 
        backgroundColor: '#ffffff',
        cacheBust: true,
      });
      const link = document.createElement('a');
      link.download = `AI-Poster-Design-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Erreur d'exportation:", err);
    } finally {
      setZoom(originalZoom);
      setLoading(false);
    }
  };

  const updateLayer = (id: string, updates: Partial<Layer>, saveToHistory = true) => {
    const newLayers = layers.map(l => l.id === id ? { ...l, ...updates } : l);
    setLayers(newLayers);
    if (saveToHistory) {
      pushToHistory(newLayers);
    }
  };

  const deleteLayer = (id: string) => {
    const newLayers = layers.filter(l => l.id !== id);
    setLayers(newLayers);
    pushToHistory(newLayers);
    if (selectedLayerId === id) setSelectedLayerId(null);
  };

  const handleDragStart = (index: number) => setDraggedItemIndex(index);
  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedItemIndex === null || draggedItemIndex === index) return;
    const newLayers = [...layers];
    const draggedItem = newLayers[draggedItemIndex];
    newLayers.splice(draggedItemIndex, 1);
    newLayers.splice(index, 0, draggedItem);
    setDraggedItemIndex(index);
    setLayers(newLayers);
  };

  const selectedLayer = layers.find(l => l.id === selectedLayerId);

  return (
    <div className="flex h-screen bg-slate-950 text-white overflow-hidden selection:bg-indigo-500/30">
      {/* Sidebar Navigation */}
      <aside className={`w-20 bg-slate-900 border-r border-slate-800 flex flex-col items-center py-8 gap-8 z-50 transition-transform duration-500 ${!showSidebars ? '-translate-x-full' : ''}`}>
        <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-500/20 mb-4 cursor-pointer hover:rotate-6 transition-transform">
          <Sparkles size={24} className="text-white" />
        </div>
        
        <button onClick={() => { setActiveTool('edit'); setIsManualSelection(false); }} className={`p-3 rounded-xl transition-all hover:scale-110 active:scale-95 ${activeTool === 'edit' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'text-slate-500 hover:text-white hover:bg-slate-800'}`}>
          <Eraser size={24} />
        </button>
        <button onClick={() => { setActiveTool('background'); setIsManualSelection(false); }} className={`p-3 rounded-xl transition-all hover:scale-110 active:scale-95 ${activeTool === 'background' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'text-slate-500 hover:text-white hover:bg-slate-800'}`}>
          <ImageIcon size={24} />
        </button>
        <button onClick={() => { setActiveTool('text'); setIsManualSelection(false); }} className={`p-3 rounded-xl transition-all hover:scale-110 active:scale-95 ${activeTool === 'text' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'text-slate-500 hover:text-white hover:bg-slate-800'}`}>
          <Type size={24} />
        </button>
        <button onClick={() => { setActiveTool('layers'); setIsManualSelection(false); }} className={`p-3 rounded-xl transition-all hover:scale-110 active:scale-95 ${activeTool === 'layers' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20' : 'text-slate-500 hover:text-white hover:bg-slate-800'}`}>
          <Layers size={24} />
        </button>

        <div className="mt-auto space-y-4">
          <button onClick={() => setZoom(prev => Math.max(0.1, prev - 0.1))} className="p-3 text-slate-500 hover:text-white transition-colors"><ZoomOut size={20} /></button>
          <button onClick={fitToScreen} className="p-3 text-slate-500 hover:text-indigo-400 transition-colors" title="Ajuster"><Maximize size={20} /></button>
          <button onClick={() => setZoom(prev => Math.min(3, prev + 0.1))} className="p-3 text-slate-500 hover:text-white transition-colors"><ZoomIn size={20} /></button>
          <div className="w-px h-8 bg-slate-800 mx-auto"></div>
          <button onClick={handleDownload} disabled={layers.length === 0} className="p-3 bg-white/5 rounded-xl text-white hover:bg-white/10 transition-all active:scale-90"><Download size={24} /></button>
        </div>
      </aside>

      {/* Tool Panel */}
      <div className={`w-80 bg-slate-900 border-r border-slate-800 p-6 overflow-y-auto z-40 transition-all duration-500 ${!showSidebars ? '-ml-80' : ''}`}>
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-xl font-bold capitalize tracking-tight">{activeTool === 'edit' ? 'Retouche IA' : activeTool === 'background' ? 'Fond IA' : activeTool === 'text' ? 'Texte IA' : 'Calques'}</h2>
          <button onClick={() => setShowSidebars(false)} className="text-slate-500 hover:text-white transition-colors"><ChevronLeft/></button>
        </div>
        
        {activeTool === 'edit' && (
          <div className="space-y-6 animate-in slide-in-from-left-4 duration-300">
            <div className="flex bg-slate-800 p-1 rounded-2xl gap-1 border border-slate-700">
              <button onClick={() => setIsManualSelection(false)} className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${!isManualSelection ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}>Auto</button>
              <button onClick={() => setIsManualSelection(true)} className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${isManualSelection ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}>Manuel</button>
            </div>
            <div className="space-y-4">
              <label className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Taille du pinceau</label>
              <input type="range" min="5" max="150" value={brushSize} onChange={(e) => setBrushSize(parseInt(e.target.value))} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
            </div>
            {!isManualSelection ? (
              <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="Décrivez l'objet à supprimer..." className="w-full h-32 bg-slate-800 border border-slate-700 rounded-2xl p-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none font-medium" />
            ) : (
              <div className="p-4 bg-indigo-500/5 border border-indigo-500/20 rounded-2xl">
                 <p className="text-sm text-slate-300 leading-relaxed font-light"><MousePointer2 size={16} className="inline mr-2 text-indigo-400" /> Marquez les zones sur l'affiche.</p>
                 <button onClick={clearMask} className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-bold mt-2 border border-slate-700 transition-all"><RotateCcw size={14} className="inline mr-1" /> Réinitialiser</button>
              </div>
            )}
            <button disabled={loading || (!isManualSelection && !aiPrompt)} onClick={() => applyAIEdit('magic-erase')} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 rounded-2xl font-bold flex items-center justify-center gap-2 shadow-xl shadow-indigo-500/20 transition-all active:scale-95">{loading ? <div className="animate-spin rounded-full h-5 w-5 border-2 border-white/30 border-t-white" /> : <Sparkles size={18} />} Lancer</button>
          </div>
        )}

        {activeTool === 'background' && (
          <div className="space-y-6">
            <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="Décrivez le nouveau fond (ex: Plage tropicale, studio minimaliste...)" className="w-full h-32 bg-slate-800 border border-slate-700 rounded-2xl p-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none font-medium" />
            <button disabled={loading || !aiPrompt} onClick={() => applyAIEdit('replace-bg')} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 rounded-2xl font-bold flex items-center justify-center gap-2 shadow-xl shadow-indigo-500/20 transition-all active:scale-95">{loading ? <div className="animate-spin rounded-full h-5 w-5 border-2 border-white/30 border-t-white" /> : <Sparkles size={18} />} Remplacer le fond</button>
          </div>
        )}

        {activeTool === 'text' && (
          <div className="space-y-6 animate-in slide-in-from-left-4 duration-300">
             <div className="space-y-4 p-5 bg-indigo-600/5 border border-indigo-500/20 rounded-2xl shadow-sm">
                <div className="flex items-center gap-2 mb-2">
                  <Wand2 size={16} className="text-indigo-400" />
                  <label className="text-[10px] font-black uppercase text-indigo-400 tracking-widest">Générateur Créatif</label>
                </div>
                <textarea 
                  value={sloganContext}
                  onChange={(e) => setSloganContext(e.target.value)}
                  placeholder="Décrivez votre produit ou l'ambiance (ex: Parfum de luxe, voiture de sport...)"
                  className="w-full h-24 bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none placeholder:text-slate-600"
                />
                <button 
                  onClick={handleGenerateSlogans}
                  disabled={loading}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-indigo-600/10"
                >
                  {loading ? <div className="animate-spin rounded-full h-4 w-4 border-2 border-white/30 border-t-white" /> : <Sparkles size={14} />}
                  Inspirer des slogans
                </button>
             </div>

             {suggestedSlogans.length > 0 && (
               <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-500">
                  <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest ml-2 mb-3">Suggestions de l'IA</p>
                  {suggestedSlogans.map((slogan, idx) => (
                    <button 
                      key={idx}
                      onClick={() => addSloganToCanvas(slogan)}
                      className="w-full p-3 bg-slate-800 border border-slate-700 rounded-xl text-xs text-left hover:border-indigo-500 hover:bg-indigo-500/5 transition-all group"
                    >
                      <span className="text-slate-300 group-hover:text-white leading-relaxed">{slogan}</span>
                      <Plus size={12} className="float-right text-slate-600 group-hover:text-indigo-400 mt-0.5" />
                    </button>
                  ))}
               </div>
             )}

             <div className="h-px bg-slate-800/60 my-6"></div>

             <div className="space-y-4">
              <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest ml-2">Calques de texte</p>
              <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                {layers.filter(l => l.type === 'text').map(layer => (
                  <div key={layer.id} className="p-4 bg-slate-800 border border-slate-700 rounded-2xl hover:border-indigo-500/30 transition-all group">
                    <input value={layer.content} onChange={(e) => updateLayer(layer.id, { content: e.target.value })} className="bg-transparent w-full font-bold mb-4 outline-none border-b border-transparent focus:border-indigo-500/30 text-sm" />
                    <div className="flex justify-between items-center">
                      <input type="color" value={layer.color} onChange={(e) => updateLayer(layer.id, { color: e.target.value })} className="w-8 h-8 rounded-full border-none bg-transparent cursor-pointer ring-2 ring-slate-700 hover:ring-indigo-500 transition-all shadow-md" />
                      <div className="flex items-center bg-slate-900 rounded-xl p-1 border border-slate-700 shadow-inner">
                        <button onClick={() => updateLayer(layer.id, { fontSize: Math.max(8, (layer.fontSize || 24) - 2) })} className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400">-</button>
                        <span className="text-[10px] font-bold px-1 tabular-nums w-8 text-center">{layer.fontSize}</span>
                        <button onClick={() => updateLayer(layer.id, { fontSize: (layer.fontSize || 24) + 2 })} className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400">+</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
             </div>
          </div>
        )}

        {activeTool === 'layers' && (
          <div className="space-y-4">
            <button onClick={() => logoInputRef.current?.click()} className="w-full py-3.5 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center gap-2 border border-slate-700 font-bold transition-all"><Upload size={18} /> Importer Logo</button>
            <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar">
              {layers.map((layer, index) => (
                <div key={layer.id} draggable onDragStart={() => handleDragStart(index)} onDragOver={(e) => handleDragOver(e, index)} onDragEnd={() => setDraggedItemIndex(null)} onClick={() => setSelectedLayerId(layer.id)} className={`flex items-center gap-4 p-4 rounded-2xl cursor-pointer transition-all ${selectedLayerId === layer.id ? 'bg-indigo-600/10 border border-indigo-500/50 shadow-lg' : 'bg-slate-800/50 border border-slate-800 hover:border-slate-700'} ${draggedItemIndex === index ? 'opacity-30' : ''}`}>
                  <GripVertical size={16} className="text-slate-600 shrink-0" />
                  <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center border border-slate-700 shrink-0 overflow-hidden">
                    {layer.type === 'base' ? <ImageIcon size={16}/> : layer.type === 'text' ? <Type size={16}/> : <img src={layer.content} className="w-full h-full object-contain" />}
                  </div>
                  <div className="flex-1 min-w-0"><p className="text-xs font-bold truncate tracking-tight">{layer.type === 'text' ? layer.content : `Calque ${index + 1}`}</p></div>
                  <button onClick={(e) => { e.stopPropagation(); deleteLayer(layer.id); }} className="p-2 text-slate-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"><Trash2 size={16} /></button>
                </div>
              )).reverse()}
            </div>
          </div>
        )}
      </div>

      {/* Workspace Area */}
      <main className="flex-1 relative flex flex-col bg-[#020617] overflow-hidden">
        <div className="h-16 border-b border-slate-800/50 flex items-center justify-between px-8 bg-slate-900/60 backdrop-blur-xl z-30 shadow-sm">
           <div className="flex items-center gap-4">
              <button onClick={() => setShowSidebars(!showSidebars)} className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-all shadow-sm"><AlignJustify size={20}/></button>
              <div className="h-4 w-px bg-slate-800"></div>
              <p className="text-[10px] font-black text-slate-400 tracking-[0.3em] uppercase hidden sm:block">Affiche Personnalisée • {canvasDimensions.width}:{canvasDimensions.height}</p>
              
              <div className="flex items-center gap-1 ml-4 border-l border-slate-800 pl-4">
                <button 
                  onClick={undo} 
                  disabled={historyIndex === 0}
                  className="p-2 text-slate-400 hover:text-white disabled:opacity-20 transition-all"
                  title="Annuler (Ctrl+Z)"
                >
                  <Undo2 size={18} />
                </button>
                <button 
                  onClick={redo} 
                  disabled={historyIndex >= history.length - 1}
                  className="p-2 text-slate-400 hover:text-white disabled:opacity-20 transition-all"
                  title="Rétablir (Ctrl+Y)"
                >
                  <Redo2 size={18} />
                </button>
              </div>
           </div>
           <div className="flex items-center gap-4 sm:gap-6">
              <div className="flex items-center bg-slate-900/80 rounded-full px-3 py-1.5 border border-slate-800 gap-3 shadow-inner">
                 <button onClick={() => setZoom(prev => Math.max(0.1, prev - 0.1))} className="text-slate-500 hover:text-white transition-colors"><ZoomOut size={16}/></button>
                 <button onClick={fitToScreen} className="text-[11px] font-mono font-black w-14 text-center text-indigo-400 hover:text-indigo-300">{(zoom * 100).toFixed(0)}%</button>
                 <button onClick={() => setZoom(prev => Math.min(3, prev + 0.1))} className="text-slate-500 hover:text-white transition-colors"><ZoomIn size={16}/></button>
              </div>
              <button onClick={handleDownload} disabled={layers.length === 0} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-full font-black text-[10px] uppercase tracking-widest shadow-xl shadow-indigo-600/10 transition-all flex items-center gap-2 active:scale-95"><Download size={16} /> Exporter HD</button>
           </div>
        </div>

        <div ref={workspaceRef} className="flex-1 relative overflow-auto custom-scrollbar flex items-center justify-center bg-[radial-gradient(circle_at_center,#111827_0%,#020617_100%)] p-12">
          {layers.length === 0 ? (
            <div className="text-center animate-in fade-in zoom-in duration-700 p-8 max-w-lg">
              <div className="w-24 h-24 bg-indigo-500/10 rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 border border-indigo-500/20 shadow-2xl shadow-indigo-500/5"><Sparkles size={44} className="text-indigo-500 animate-pulse" /></div>
              <h1 className="text-4xl font-brand mb-4 bg-gradient-to-br from-white to-slate-500 bg-clip-text text-transparent italic">Studio Publicitaire IA</h1>
              <p className="text-slate-400 mb-10 text-lg font-light leading-relaxed">Importez une base et l'IA adaptera le canevas.</p>
              <button onClick={() => fileInputRef.current?.click()} className="px-12 py-5 bg-white text-slate-900 hover:bg-indigo-50 rounded-3xl font-black text-[11px] uppercase tracking-[0.2em] transition-all shadow-2xl active:scale-105 active:scale-95"><Upload size={20} className="inline mr-2" /> Sélectionner une image</button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleBaseImageUpload} />
            </div>
          ) : (
            <div 
              className="relative transition-transform duration-200 ease-out flex items-center justify-center" 
              style={{ 
                transform: `scale(${zoom})`, 
                width: canvasDimensions.width, 
                height: canvasDimensions.height 
              }}
            >
              {/* --- LE CONTENU CAPTURÉ (canvasRef) --- */}
              <div 
                ref={canvasRef} 
                className="relative shadow-[0_0_150px_-30px_rgba(0,0,0,1)] overflow-hidden bg-white rounded-sm" 
                style={{ width: `${canvasDimensions.width}px`, height: `${canvasDimensions.height}px` }}
              >
                {layers.map(layer => {
                  const isLogo = layer.type === 'logo';
                  const shapeStyle = isLogo ? {
                    borderRadius: layer.bgShape === 'circle' ? '9999px' : (layer.borderRadius || 0) + 'px',
                    padding: (layer.padding || 0) + 'px',
                    backgroundColor: layer.bgShape !== 'none' ? '#FFFFFF' : 'transparent',
                    border: layer.borderWidth ? `${layer.borderWidth}px solid ${layer.borderColor}` : 'none',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  } : {};

                  return (
                    <div
                      key={layer.id}
                      onMouseDown={(e) => handleLayerMouseDown(e, layer)}
                      className={`absolute transition-all ${selectedLayerId === layer.id ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white cursor-grab active:cursor-grabbing z-[90]' : 'z-[10]'}`}
                      style={{
                        top: `${layer.y}%`,
                        left: `${layer.x}%`,
                        width: layer.width ? `${layer.width}%` : 'auto',
                        opacity: layer.opacity,
                        transform: `translate(-50%, -50%) rotate(${layer.rotation || 0}deg)`,
                        userSelect: 'none',
                        pointerEvents: isManualSelection ? 'none' : 'auto',
                        ...shapeStyle
                      }}
                    >
                      {layer.type === 'base' && (
                        <img 
                          src={layer.content} 
                          alt="Base" 
                          className="w-full h-full object-cover" 
                          style={{ minHeight: `${canvasDimensions.height}px`, transform: 'translate(50%, 50%)' }} 
                        />
                      )}
                      {layer.type === 'text' && (
                        <h3 
                          className="font-brand leading-tight whitespace-nowrap drop-shadow-2xl px-2 text-center" 
                          style={{ fontSize: `${layer.fontSize}px`, color: layer.color, fontFamily: layer.fontFamily }}
                        >
                          {layer.content}
                        </h3>
                      )}
                      {(layer.type === 'logo' || layer.type === 'image') && (
                        <img 
                          src={layer.content} 
                          alt="Element" 
                          className="w-full h-auto drop-shadow-[0_10px_20px_rgba(0,0,0,0.3)]" 
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              {/* --- FIN DU CONTENU CAPTURÉ --- */}

              {/* --- OVERLAYS D'INTERFACE (Guides, Masque, Chargement) - NON CAPTURÉS --- */}
              {activeGuides.map((guide, i) => (
                <div 
                  key={i} 
                  className={`absolute z-[95] border-indigo-500 border-dashed ${guide.type === 'h' ? 'w-full border-t border-t-indigo-500' : 'h-full border-l border-l-indigo-500'}`}
                  style={{
                    top: guide.type === 'h' ? `${guide.pos}%` : 0,
                    left: guide.type === 'v' ? `${guide.pos}%` : 0,
                    pointerEvents: 'none'
                  }}
                />
              ))}

              <canvas 
                ref={maskCanvasRef} 
                width={canvasDimensions.width} 
                height={canvasDimensions.height} 
                className={`absolute inset-0 z-[80] cursor-crosshair transition-opacity duration-500 ${isManualSelection ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} 
                onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing} onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing} 
              />

              {loading && (
                <div className="absolute inset-0 bg-slate-900/95 backdrop-blur-3xl z-[100] flex flex-col items-center justify-center text-center p-12 animate-in fade-in duration-500 rounded-sm">
                  <div className="relative mb-10">
                    <div className="w-24 h-24 border-[4px] border-indigo-500/10 border-t-indigo-500 rounded-full animate-spin"></div>
                    <Sparkles size={40} className="absolute inset-0 m-auto text-indigo-400 animate-pulse" />
                  </div>
                  <h3 className="text-3xl font-brand italic text-white mb-2">Calcul IA en cours...</h3>
                  <p className="text-slate-500 text-[9px] font-black uppercase tracking-[0.4em] opacity-60">Préparation du rendu final hyper-réaliste</p>
                </div>
              )}
              {/* --- FIN DES OVERLAYS --- */}
            </div>
          )}
        </div>
      </main>

      {/* Property Sidebar */}
      {selectedLayerId && !isManualSelection && (
        <aside className={`w-72 bg-slate-900 border-l border-slate-800 p-8 z-40 transition-all duration-500 shadow-2xl ${!showSidebars ? '-mr-72' : ''}`}>
           <div className="flex justify-between items-center mb-8">
              <h3 className="font-black text-[9px] text-slate-500 uppercase tracking-[0.35em]">Propriétés</h3>
              <button onClick={() => setSelectedLayerId(null)} className="p-2 hover:bg-slate-800 rounded-full transition-all text-slate-500 shadow-sm"><ChevronRight size={18}/></button>
           </div>
           <div className="space-y-8 overflow-y-auto max-h-[calc(100vh-120px)] pr-2 custom-scrollbar">
              
              {/* Outils Spécifiques Logo */}
              {selectedLayer?.type === 'logo' && (
                <div className="space-y-6 pt-4 border-t border-slate-800/60">
                  <h4 className="text-[10px] font-black uppercase text-indigo-400 tracking-widest">Édition Logo</h4>
                  <button 
                    onClick={handleRemoveLogoBg}
                    className="w-full py-3 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 rounded-xl flex items-center justify-center gap-2 transition-all border border-indigo-500/30 font-bold text-xs"
                  >
                    <Eraser size={14} /> Supprimer l'arrière-plan
                  </button>

                  <div className="space-y-4">
                    <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Fond du logo</label>
                    <div className="flex gap-2">
                       <button 
                        onClick={() => updateLayer(selectedLayerId, { bgShape: 'none' })}
                        className={`flex-1 py-2 rounded-lg border flex items-center justify-center gap-1 text-[10px] font-bold transition-all ${selectedLayer.bgShape === 'none' ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}
                       >
                         <Minus size={12}/> Aucun
                       </button>
                       <button 
                        onClick={() => updateLayer(selectedLayerId, { bgShape: 'circle' })}
                        className={`flex-1 py-2 rounded-lg border flex items-center justify-center gap-1 text-[10px] font-bold transition-all ${selectedLayer.bgShape === 'circle' ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}
                       >
                         <Circle size={12}/> Cercle
                       </button>
                       <button 
                        onClick={() => updateLayer(selectedLayerId, { bgShape: 'square' })}
                        className={`flex-1 py-2 rounded-lg border flex items-center justify-center gap-1 text-[10px] font-bold transition-all ${selectedLayer.bgShape === 'square' ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}
                       >
                         <Square size={12}/> Carré
                       </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Rembourrage (Padding)</label>
                      <span className="text-[9px] font-mono text-slate-400">{selectedLayer.padding}px</span>
                    </div>
                    <input type="range" min="0" max="50" value={selectedLayer.padding || 0} onChange={(e) => updateLayer(selectedLayerId, { padding: parseInt(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
                  </div>

                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Arrondi Cadre</label>
                      <span className="text-[9px] font-mono text-slate-400">{selectedLayer.borderRadius}px</span>
                    </div>
                    <input type="range" min="0" max="100" value={selectedLayer.borderRadius || 0} onChange={(e) => updateLayer(selectedLayerId, { borderRadius: parseInt(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
                  </div>

                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Bordure</label>
                      <span className="text-[9px] font-mono text-slate-400">{selectedLayer.borderWidth}px</span>
                    </div>
                    <input type="range" min="0" max="10" value={selectedLayer.borderWidth || 0} onChange={(e) => updateLayer(selectedLayerId, { borderWidth: parseInt(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
                  </div>
                </div>
              )}

              <div className="space-y-5 pt-6 border-t border-slate-800/60">
                <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Rotation</label>
                <input type="range" min="-180" max="180" value={selectedLayer?.rotation || 0} onChange={(e) => updateLayer(selectedLayerId, { rotation: parseInt(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
              </div>

              <div className="space-y-5">
                <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Opacité</label>
                <input type="range" min="0" max="1" step="0.01" value={selectedLayer?.opacity || 1} onChange={(e) => updateLayer(selectedLayerId, { opacity: parseFloat(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
              </div>

              {selectedLayer?.type !== 'base' && (
                <div className="space-y-5">
                  <label className="text-[9px] text-slate-500 uppercase font-black tracking-widest">Échelle</label>
                  <input type="range" min="5" max="300" value={selectedLayer?.width || 20} onChange={(e) => updateLayer(selectedLayerId, { width: parseInt(e.target.value) })} className="w-full accent-indigo-500 h-1 bg-slate-800 rounded-full appearance-none cursor-pointer" />
                </div>
              )}

              <button onClick={() => deleteLayer(selectedLayerId)} className="w-full py-4 bg-red-500/5 hover:bg-red-500/10 text-red-500 rounded-2xl flex items-center justify-center gap-2 transition-all mt-6 border border-red-500/10 font-black text-[9px] uppercase tracking-[0.25em] shadow-sm active:scale-95"><Trash2 size={16} /> Supprimer l'élément</button>
           </div>
        </aside>
      )}
    </div>
  );
};

export default App;
