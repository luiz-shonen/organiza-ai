import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  collection,
  collectionGroup,
  doc,
  documentId,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  getDocsFromServer as fetchDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  where,
  limit,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  QueryConstraint,
  WhereFilterOp,
  OrderByDirection,
  Timestamp,
  WithFieldValue,
  UpdateData,
  DocumentData,
  SetOptions,
  writeBatch,
} from 'firebase/firestore';
import { FirebaseService } from './firebase.service';
import { FirestoreBatchOperations } from '../models';

@Injectable({ providedIn: 'root' })
export class FirestoreGateway {
  private readonly firestore = inject(FirebaseService).firestore;

  where(fieldPath: string, opStr: WhereFilterOp, value: unknown): QueryConstraint {
    return where(fieldPath, opStr, value);
  }

  /** Documents whose id is one of `ids` (Firestore takes at most 30 per query). */
  whereIdIn(ids: readonly string[]): QueryConstraint {
    return where(documentId(), 'in', [...ids]);
  }

  orderBy(fieldPath: string, directionStr?: OrderByDirection): QueryConstraint {
    return directionStr ? orderBy(fieldPath, directionStr) : orderBy(fieldPath);
  }

  limit(limitNumber: number): QueryConstraint {
    return limit(limitNumber);
  }

  arrayUnion(...elements: unknown[]): unknown {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return { __mockArrayOp: 'union', elements };
    }
    return arrayUnion(...elements);
  }

  arrayRemove(...elements: unknown[]): unknown {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return { __mockArrayOp: 'remove', elements };
    }
    return arrayRemove(...elements);
  }

  /** E2E mock store: applies `arrayUnion` / `arrayRemove` the way Firestore does. */
  private applyMockArrayOps(
    current: Record<string, unknown>,
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    const next: Record<string, unknown> = { ...current };
    for (const [key, value] of Object.entries(data)) {
      const op = value as { __mockArrayOp?: 'union' | 'remove'; elements?: unknown[] } | null;
      if (op && typeof op === 'object' && op.__mockArrayOp) {
        const list = Array.isArray(current[key]) ? (current[key] as unknown[]) : [];
        const elements = op.elements ?? [];
        next[key] =
          op.__mockArrayOp === 'union'
            ? [...list, ...elements.filter((e) => !list.includes(e))]
            : list.filter((e) => !elements.includes(e));
      } else {
        next[key] = value;
      }
    }
    return next;
  }

  serverTimestamp(): unknown {
    return serverTimestamp();
  }

  timestampToDate(timestamp: unknown): Date | null {
    if (timestamp instanceof Timestamp) {
      return timestamp.toDate();
    }
    if (timestamp && typeof timestamp === 'object' && 'seconds' in timestamp) {
      return new Date((timestamp as { seconds: number }).seconds * 1000);
    }
    return null;
  }

  async getDoc<T>(path: string): Promise<T | null> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const lastSlash = path.lastIndexOf('/');
      const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
      const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
      const list = (window.__MOCK_DOCUMENTS__[col] || []) as (T & { id: string })[];
      const found = list.find((item) => item.id === id);
      return found ? (found as T) : null;
    }
    const docRef = doc(this.firestore, path);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as T;
  }

  async getDocWithId<T>(path: string): Promise<(T & { id: string }) | null> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const lastSlash = path.lastIndexOf('/');
      const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
      const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
      const list = (window.__MOCK_DOCUMENTS__[col] || []) as (T & { id: string })[];
      const found = list.find((item) => item.id === id);
      return found ? { ...found } : null;
    }
    const docRef = doc(this.firestore, path);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as T),
    };
  }

  async getDocs<T>(
    path: string,
    ...queryConstraints: QueryConstraint[]
  ): Promise<(T & { id: string })[]> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return [...(window.__MOCK_DOCUMENTS__[path] || [])] as (T & { id: string })[];
    }
    const colRef = collection(this.firestore, path);
    const q = queryConstraints.length > 0 ? query(colRef, ...queryConstraints) : colRef;
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as T),
    }));
  }

  /**
   * The whole collection as the server has it, never the browser cache: for writes that act on
   * what is missing (a cache holding only part of it would read as "everyone else is gone").
   */
  async getDocsFromServer<T>(path: string): Promise<(T & { id: string })[]> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return [...(window.__MOCK_DOCUMENTS__[path] || [])] as (T & { id: string })[];
    }
    const snap = await fetchDocsFromServer(collection(this.firestore, path));
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as T),
    }));
  }

  async getCollectionGroupDocs<T>(
    collectionId: string,
    ...queryConstraints: QueryConstraint[]
  ): Promise<(T & { id: string; parentId?: string })[]> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return [...(window.__MOCK_DOCUMENTS__[collectionId] || [])] as (T & { id: string })[];
    }
    const groupRef = collectionGroup(this.firestore, collectionId);
    const q = queryConstraints.length > 0 ? query(groupRef, ...queryConstraints) : groupRef;
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      // The document that holds the subcollection, e.g. the event of a guest.
      parentId: d.ref.parent.parent?.id,
      ...(d.data() as T),
    }));
  }

  async setDoc<T extends DocumentData = DocumentData>(
    path: string,
    data: Partial<T> | WithFieldValue<T>,
    options?: SetOptions,
  ): Promise<void> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const lastSlash = path.lastIndexOf('/');
      const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
      const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
      const store = window.__MOCK_DOCUMENTS__;
      if (!store[col]) store[col] = [];
      const idx = store[col].findIndex((item) => item.id === id);
      if (idx !== -1) {
        store[col][idx] =
          options && 'merge' in options && options.merge
            ? { ...store[col][idx], ...(data as Record<string, unknown>) }
            : { id, ...(data as Record<string, unknown>) };
      } else {
        store[col].push({ id, ...(data as Record<string, unknown>) });
      }
      window.dispatchEvent(new CustomEvent('__mock_doc_change__', { detail: { path } }));
      return;
    }
    const docRef = doc(this.firestore, path);
    if (options) {
      await setDoc(docRef, data as WithFieldValue<DocumentData>, options);
    } else {
      await setDoc(docRef, data as WithFieldValue<DocumentData>);
    }
  }

  async updateDoc<T extends DocumentData = DocumentData>(
    path: string,
    data: Partial<T> | UpdateData<T>,
  ): Promise<void> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const lastSlash = path.lastIndexOf('/');
      const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
      const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
      const store = window.__MOCK_DOCUMENTS__;
      if (store[col]) {
        const idx = store[col].findIndex((item) => item.id === id);
        if (idx !== -1) {
          store[col][idx] = this.applyMockArrayOps(
            store[col][idx] as Record<string, unknown>,
            data as Record<string, unknown>,
          ) as (typeof store)[string][number];
        }
      }
      window.dispatchEvent(new CustomEvent('__mock_doc_change__', { detail: { path } }));
      return;
    }
    const docRef = doc(this.firestore, path);
    await updateDoc(docRef, data as UpdateData<DocumentData>);
  }

  async deleteDoc(path: string): Promise<void> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const lastSlash = path.lastIndexOf('/');
      const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
      const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
      const store = window.__MOCK_DOCUMENTS__;
      if (store[col]) {
        store[col] = store[col].filter((item) => item.id !== id);
      }
      window.dispatchEvent(new CustomEvent('__mock_doc_change__', { detail: { path } }));
      return;
    }
    const docRef = doc(this.firestore, path);
    await deleteDoc(docRef);
  }

  /** A fresh document id in `collectionPath`, for writing a document and its mirror in one batch. */
  newId(collectionPath: string): string {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return 'doc_' + Math.random().toString(36).substring(2, 9);
    }
    return doc(collection(this.firestore, collectionPath)).id;
  }

  async addDoc<T extends DocumentData = DocumentData>(
    path: string,
    data: T | WithFieldValue<T>,
  ): Promise<string> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const store = window.__MOCK_DOCUMENTS__;
      if (!store[path]) store[path] = [];
      const newId = 'doc_' + Math.random().toString(36).substring(2, 9);
      store[path].push({ id: newId, ...(data as Record<string, unknown>) });
      window.dispatchEvent(new CustomEvent('__mock_doc_change__', { detail: { path } }));
      return newId;
    }
    const colRef = collection(this.firestore, path);
    const docRef = await addDoc(colRef, data as WithFieldValue<DocumentData>);
    return docRef.id;
  }

  collectionSnapshot<T>(
    path: string,
    ...queryConstraints: QueryConstraint[]
  ): Observable<(T & { id: string })[]> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return new Observable<(T & { id: string })[]>((subscriber) => {
        const store = window.__MOCK_DOCUMENTS__!;
        const emit = () => {
          const docs = (store[path] || []) as (T & { id: string })[];
          subscriber.next([...docs]);
        };
        emit();
        const handler = (e: Event) => {
          const customEvent = e as CustomEvent<{ path?: string }>;
          if (customEvent.detail?.path === path || customEvent.detail?.path?.startsWith(path)) {
            emit();
          }
        };
        window.addEventListener('__mock_doc_change__', handler);
        return () => window.removeEventListener('__mock_doc_change__', handler);
      });
    }
    return new Observable<(T & { id: string })[]>((subscriber) => {
      const colRef = collection(this.firestore, path);
      const q = queryConstraints.length > 0 ? query(colRef, ...queryConstraints) : colRef;

      const unsubscribe = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as T),
          }));
          subscriber.next(items);
        },
        (err) => subscriber.error(err),
      );

      return () => unsubscribe();
    });
  }

  /** A collection group query, live (e.g. the invites sent to one person, in every event). */
  collectionGroupSnapshot<T>(
    collectionId: string,
    ...queryConstraints: QueryConstraint[]
  ): Observable<(T & { id: string; parentId?: string })[]> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return new Observable<(T & { id: string })[]>((subscriber) => {
        subscriber.next([...(window.__MOCK_DOCUMENTS__![collectionId] || [])] as (T & {
          id: string;
        })[]);
      });
    }
    return new Observable<(T & { id: string; parentId?: string })[]>((subscriber) => {
      const groupRef = collectionGroup(this.firestore, collectionId);
      const q = queryConstraints.length > 0 ? query(groupRef, ...queryConstraints) : groupRef;
      return onSnapshot(
        q,
        (snap) =>
          subscriber.next(
            snap.docs.map((d) => ({
              id: d.id,
              parentId: d.ref.parent.parent?.id,
              ...(d.data() as T),
            })),
          ),
        (err) => subscriber.error(err),
      );
    });
  }

  docSnapshot<T>(path: string): Observable<(T & { id: string }) | null> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      return new Observable<(T & { id: string }) | null>((subscriber) => {
        const lastSlash = path.lastIndexOf('/');
        const col = lastSlash !== -1 ? path.substring(0, lastSlash) : path;
        const id = lastSlash !== -1 ? path.substring(lastSlash + 1) : '';
        const store = window.__MOCK_DOCUMENTS__!;
        const emit = () => {
          const list = (store[col] || []) as (T & { id: string })[];
          const doc = list.find((item) => item.id === id) || null;
          subscriber.next(doc ? { ...doc } : null);
        };
        emit();
        const handler = (e: Event) => {
          const customEvent = e as CustomEvent<{ path?: string }>;
          if (customEvent.detail?.path === path || customEvent.detail?.path?.startsWith(col)) {
            emit();
          }
        };
        window.addEventListener('__mock_doc_change__', handler);
        return () => window.removeEventListener('__mock_doc_change__', handler);
      });
    }
    return new Observable<(T & { id: string }) | null>((subscriber) => {
      const docRef = doc(this.firestore, path);

      const unsubscribe = onSnapshot(
        docRef,
        (snap) => {
          if (!snap.exists()) {
            subscriber.next(null);
          } else {
            subscriber.next({
              id: snap.id,
              ...(snap.data() as T),
            });
          }
        },
        (err) => subscriber.error(err),
      );

      return () => unsubscribe();
    });
  }

  async runBatch(fn: (batch: FirestoreBatchOperations) => void | Promise<void>): Promise<void> {
    if (typeof window !== 'undefined' && window.__MOCK_DOCUMENTS__) {
      const ops: FirestoreBatchOperations = {
        set: (path, data, options) => {
          this.setDoc(path, data as Partial<DocumentData>, options);
        },
        update: (path, data) => {
          this.updateDoc(path, data as Partial<DocumentData>);
        },
        delete: (path) => {
          this.deleteDoc(path);
        },
      };
      await fn(ops);
      return;
    }
    const batch = writeBatch(this.firestore);
    const ops: FirestoreBatchOperations = {
      set: (path, data, options) => {
        const docRef = doc(this.firestore, path);
        if (options) {
          batch.set(docRef, data as WithFieldValue<DocumentData>, options);
        } else {
          batch.set(docRef, data as WithFieldValue<DocumentData>);
        }
      },
      update: (path, data) => {
        const docRef = doc(this.firestore, path);
        batch.update(docRef, data as UpdateData<DocumentData>);
      },
      delete: (path) => {
        const docRef = doc(this.firestore, path);
        batch.delete(docRef);
      },
    };
    await fn(ops);
    await batch.commit();
  }
}
