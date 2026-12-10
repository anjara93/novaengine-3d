import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Car,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Search,
  SlidersHorizontal,
  Video,
} from 'lucide-react';

export type AddableColliderKind = 'box_collider' | 'mesh_collider';
export type AddableComponentKind =
  | AddableColliderKind
  | 'volume_profile'
  | 'car_controller'
  | 'camera_tps';
type ComponentCategory = 'Physics' | 'Camera' | 'Rendering';

interface ComponentCatalogItem {
  kind: AddableComponentKind;
  name: string;
  category: ComponentCategory;
  description: string;
}

const COMPONENT_CATALOG: ComponentCatalogItem[] = [
  {
    kind: 'box_collider',
    name: 'Box Collider',
    category: 'Physics',
    description: 'Collision cubique avec centre, dimensions et mode Trigger.',
  },
  {
    kind: 'mesh_collider',
    name: 'Mesh Collider',
    category: 'Physics',
    description: 'Collision basée sur la géométrie exacte ou une enveloppe convexe.',
  },
  {
    kind: 'car_controller',
    name: 'Car Controller',
    category: 'Physics',
    description: 'Véhicule avec 4 pneus glissables, Wheel Colliders intégrés et suspension.',
  },
  {
    kind: 'camera_tps',
    name: 'Camera TPS',
    category: 'Camera',
    description: 'Caméra fluide à la 3ème personne suivant une cible (voiture, perso...).',
  },
  {
    kind: 'volume_profile',
    name: 'Volume Profile',
    category: 'Rendering',
    description: 'Ciel, exposition, tonemapping, bloom, AO, brouillard et effets caméra.',
  },
];

interface AddComponentMenuProps {
  onAddComponent: (kind: AddableComponentKind) => void;
  hasMesh: boolean;
}

export function AddComponentMenu({ onAddComponent, hasMesh }: AddComponentMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'root' | ComponentCategory>('root');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setActiveCategory('root');
      setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const query = search.trim().toLowerCase();
  const filteredItems = COMPONENT_CATALOG.filter((item) => {
    const matchesCategory = activeCategory === 'root' || item.category === activeCategory;
    const matchesSearch =
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.category.toLowerCase().includes(query) ||
      item.description.toLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

  const handleSelect = (kind: AddableComponentKind) => {
    onAddComponent(kind);
    setIsOpen(false);
  };

  const renderItem = (item: ComponentCatalogItem) => (
    <button
      key={item.kind}
      type="button"
      onClick={() => handleSelect(item.kind)}
      disabled={item.kind === 'mesh_collider' && !hasMesh}
      className="w-full text-left px-3 py-2 hover:bg-[#2c5d87]/60 disabled:opacity-50 disabled:cursor-not-allowed flex items-start gap-2.5 transition-colors cursor-pointer"
    >
      {item.kind === 'box_collider' ? (
        <Box className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
      ) : item.kind === 'mesh_collider' ? (
        <Layers className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
      ) : item.kind === 'car_controller' ? (
        <Car className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
      ) : item.kind === 'camera_tps' ? (
        <Video className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
      ) : (
        <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-100 flex items-center gap-2">
          <span>{item.name}</span>
          <span className="text-[10px] text-zinc-400">{item.category}</span>
        </div>
        <div className="text-[10.5px] text-zinc-400 leading-tight mt-0.5">
          {item.description}
        </div>
        {item.kind === 'mesh_collider' && !hasMesh && (
          <div className="text-[10px] text-amber-400 mt-0.5">
            Aucun maillage 3D sur cet objet
          </div>
        )}
      </div>
    </button>
  );

  return (
    <div className="relative mt-3" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full py-2 px-3 rounded bg-[#2d323b] hover:bg-[#373d48] border border-[#454c59] text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5 text-blue-400" />
        <span>Add Component</span>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 bottom-full mb-1.5 bg-[#1e2024] border border-[#3d424d] rounded-md shadow-2xl z-50 overflow-hidden">
          <div className="p-2 border-b border-[#2f333b] bg-[#24272c]">
            <div className="flex items-center gap-1.5 bg-[#16171a] border border-[#373c46] rounded px-2 py-1 focus-within:border-blue-500">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un composant..."
                className="w-full bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 outline-none"
              />
            </div>
          </div>

          <div className="px-2.5 py-1.5 bg-[#25282e] border-b border-[#2f333b] flex items-center justify-between text-[11px] font-semibold text-zinc-300">
            {query ? (
              <span>Résultats ({filteredItems.length})</span>
            ) : activeCategory === 'root' ? (
              <span>Catégories</span>
            ) : (
              <button
                type="button"
                onClick={() => setActiveCategory('root')}
                className="flex items-center gap-1 text-zinc-200 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{activeCategory}</span>
              </button>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto py-1">
            {query || activeCategory !== 'root' ? (
              filteredItems.length > 0 ? (
                filteredItems.map(renderItem)
              ) : (
                <div className="px-3 py-4 text-center text-xs text-zinc-500">
                  Aucun composant trouvé
                </div>
              )
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveCategory('Physics')}
                  className="w-full text-left px-3 py-2 hover:bg-[#2c5d87]/60 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Box className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-medium text-zinc-100">Physics</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCategory('Camera')}
                  className="w-full text-left px-3 py-2 hover:bg-[#2c5d87]/60 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-medium text-zinc-100">Camera</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCategory('Rendering')}
                  className="w-full text-left px-3 py-2 hover:bg-[#2c5d87]/60 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-sky-400" />
                    <span className="text-xs font-medium text-zinc-100">Rendering</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
