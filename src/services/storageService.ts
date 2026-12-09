import { openDB, type DBSchema } from 'idb';
import type {
  AssemblyMode,
  AssetRecord,
  CoverInterpretation,
  FlipbookSettings,
  PageItem,
} from '../types/flipbook';

interface PrimacorDB extends DBSchema {
  projects: {
    key: string;
    value: {
      id: string;
      updatedAt: number;
      projectName: string;
      assemblyMode: AssemblyMode;
      coverInterpretation: CoverInterpretation;
      coverPages: PageItem[];
      interiorPages: PageItem[];
      settings: FlipbookSettings;
    };
  };
  assets: {
    key: string;
    value: AssetRecord;
  };
}

const DB_NAME = 'primacor-flipbook-pro-db';
const DB_VERSION = 1;
const CURRENT_PROJECT_KEY = 'autosave-current';

async function getDb() {
  return openDB<PrimacorDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('assets')) {
        db.createObjectStore('assets', { keyPath: 'id' });
      }
    },
  });
}

export async function saveProjectToIndexedDB(payload: {
  projectName: string;
  assemblyMode: AssemblyMode;
  coverInterpretation: CoverInterpretation;
  coverPages: PageItem[];
  interiorPages: PageItem[];
  settings: FlipbookSettings;
  assets: Record<string, AssetRecord>;
}) {
  const db = await getDb();
  const tx = db.transaction(['projects', 'assets'], 'readwrite');

  await tx.objectStore('projects').put({
    id: CURRENT_PROJECT_KEY,
    updatedAt: Date.now(),
    projectName: payload.projectName,
    assemblyMode: payload.assemblyMode,
    coverInterpretation: payload.coverInterpretation,
    coverPages: payload.coverPages,
    interiorPages: payload.interiorPages,
    settings: payload.settings,
  });

  // Salva apenas assets referenciados
  const referencedIds = new Set<string>();
  [...payload.coverPages, ...payload.interiorPages].forEach((p) => {
    if (p.assetId) referencedIds.add(p.assetId);
  });

  const assetStore = tx.objectStore('assets');
  for (const id of referencedIds) {
    const asset = payload.assets[id];
    if (asset) {
      await assetStore.put(asset);
    }
  }

  await tx.done;
}

export async function loadProjectFromIndexedDB() {
  const db = await getDb();
  const project = await db.get('projects', CURRENT_PROJECT_KEY);
  if (!project) return null;

  const allAssets = await db.getAll('assets');
  const assetsMap: Record<string, AssetRecord> = {};
  for (const a of allAssets) {
    assetsMap[a.id] = a;
  }

  return {
    ...project,
    assets: assetsMap,
  };
}

export async function clearProjectIndexedDB() {
  const db = await getDb();
  const tx = db.transaction(['projects', 'assets'], 'readwrite');
  await tx.objectStore('projects').clear();
  await tx.objectStore('assets').clear();
  await tx.done;
}
