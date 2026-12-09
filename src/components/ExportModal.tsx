import { useState } from 'react';
import { Download, Globe, Laptop, X } from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportWeb: (gameName: string) => void;
  onExportPc: (gameName: string) => Promise<void>;
}

export function ExportModal({ isOpen, onClose, onExportWeb, onExportPc }: ExportModalProps) {
  const [gameName, setGameName] = useState('MonJeu3D');
  const [isZipping, setIsZipping] = useState(false);

  if (!isOpen) return null;

  const handlePcClick = async () => {
    setIsZipping(true);
    try {
      await onExportPc(gameName);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#202227] border border-[#3d424d] rounded-lg shadow-2xl overflow-hidden">
        <div className="bg-[#272a30] px-4 py-3 border-b border-[#343842] flex items-center justify-between">
          <span className="text-sm font-semibold text-zinc-100">Exporter le jeu jouable</span>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <label className="text-xs text-zinc-400 min-w-[90px]">Nom du jeu</label>
            <input
              type="text"
              value={gameName}
              onChange={(e) => setGameName(e.target.value)}
              className="flex-1 bg-[#141518] border border-[#353942] rounded px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-blue-500"
            />
          </div>

          <div className="bg-[#181a1e] border border-[#2f333b] rounded-md p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Globe className="w-4 h-4 text-blue-400" />
                <span>Export Navigateur Web (HTML5 autonome)</span>
              </div>
              <span className="text-[10px] font-medium text-emerald-400">Jouable directement</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Télécharge un fichier <code className="text-zinc-200">.html</code> unique contenant votre terrain, modèles FBX/OBJ, textures, lumières, caméras et Physics Colliders actifs.
            </p>
            <button
              type="button"
              onClick={() => onExportWeb(gameName)}
              className="mt-1 py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger le jeu (.html)</span>
            </button>
          </div>

          <div className="bg-[#181a1e] border border-[#2f333b] rounded-md p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Laptop className="w-4 h-4 text-sky-400" />
                <span>Export PC Desktop (.zip : Fenêtre App + Projet .exe)</span>
              </div>
              <span className="text-[10px] font-medium text-zinc-400">Windows / Mac / Linux</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Contient <b className="text-zinc-200">Jouer_sur_PC.bat</b> / <b className="text-zinc-200">.sh</b> pour lancer en fenêtre dédiée, ainsi que le dossier <b className="text-zinc-200">projet-exe-electron/</b> prêt à compiler en <code className="text-zinc-200">.exe</code>.
            </p>
            <button
              type="button"
              disabled={isZipping}
              onClick={handlePcClick}
              className="mt-1 py-2 px-3 bg-[#2a3140] hover:bg-[#353e52] border border-[#4a556b] text-zinc-100 text-xs font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isZipping ? 'Création du ZIP...' : 'Télécharger le package PC (.zip)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
