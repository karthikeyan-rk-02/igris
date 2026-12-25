export type MessageRole = 'user' | 'assistant';

export type PublicModelId = 'recommended' | 'reasoning';

export type ImageAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  dataUrl: string;
}

export interface GeneratedImageData {
  mimeType: string;
  dataUrl: string;
  prompt: string;
  aspectRatio: ImageAspectRatio;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  model?: PublicModelId | string;
  attachments?: MessageAttachment[];
  generatedImage?: GeneratedImageData;
  isImageRequest?: boolean;
  imageAspectRatio?: ImageAspectRatio;
  error?: {
    message: string;
    code: string;
    retryable: boolean;
  };
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  model: PublicModelId;
  createdAt: number;
  updatedAt: number;
  isCustomTitle?: boolean;
}

export interface ModelOption {
  id: PublicModelId;
  name: string;
  description: string;
  isDefault?: boolean;
}

export type ThemeMode = 'dark' | 'midnight' | 'light';

export interface AppSettings {
  theme: ThemeMode;
  defaultModel: PublicModelId;
  sendOnEnter: boolean;
  showTimestamps: boolean;
  reducedMotion: boolean;
  compactMessages: boolean;
}

export interface ModelsApiResponse {
  configured: boolean;
  imageGenerationAvailable: boolean;
  defaultModel: PublicModelId;
  models: ModelOption[];
}

export type ChatStreamEvent =
  | { type: 'meta'; model: PublicModelId }
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string; retryable: boolean };

export interface ImageGenerateResponse {
  mimeType: string;
  base64Data?: string;
  dataUrl: string;
  aspectRatio: ImageAspectRatio;
  prompt: string;
  metadata?: {
    generatedAt: number;
    mimeType: string;
    aspectRatio: ImageAspectRatio;
  };
}

export interface ConversationGroup {
  label: string;
  conversations: Conversation[];
}

export interface SuggestionItem {
  id: string;
  title: string;
  description: string;
  prompt: string;
  category: 'explain' | 'write' | 'solve' | 'code';
}
