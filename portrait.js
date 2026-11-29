// ============================================================
// portrait.js — Campos de "Nome do Personagem" e "Imagem do
// Personagem" no topo da ficha. A imagem é convertida para Base64
// e guardada num campo de texto oculto (#charImageData), que já é
// salvo/restaurado automaticamente pelo persistence.js (que salva
// todo input/textarea/select com id). Como a <img> de pré-visualização
// não é um campo de formulário, ela não é salva/restaurada sozinha —
// por isso expomos syncPortraitPreview(), chamada pelo persistence.js
// depois de aplicar os campos de uma ficha carregada.
// ============================================================

const nameInput = document.getElementById('charDisplayName');
const uploadInput = document.getElementById('charImageUpload');
const clearBtn = document.getElementById('charImageClearBtn');
const dataInput = document.getElementById('charImageData');
const previewImg = document.getElementById('charImagePreview');
const placeholder = document.getElementById('portraitPlaceholder');

export function syncPortraitPreview() {
  if (!dataInput || !previewImg || !placeholder) return;
  if (dataInput.value) {
    previewImg.src = dataInput.value;
    previewImg.style.display = '';
    placeholder.style.display = 'none';
  } else {
    previewImg.removeAttribute('src');
    previewImg.style.display = 'none';
    placeholder.style.display = '';
  }
}

// Tamanho máximo (maior lado, em pixels) do retrato salvo na ficha. Fotos de
// celular vindas direto do upload podem ter vários metros de largura/altura
// e alguns MB — sem limite, cada saveState() grava esse base64 inteiro no
// JSON da ficha, deixando o autosave lento e o arquivo desnecessariamente
// pesado. 512px é mais que suficiente para o preview em miniatura da ficha.
const PORTRAIT_MAX_DIMENSION = 512;
const PORTRAIT_JPEG_QUALITY = 0.82;

// Redimensiona/comprime a imagem escolhida via canvas antes de gerar o base64
// final, mantendo a proporção original e nunca ampliando imagens já pequenas.
function resizeImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      img.onload = () => {
        const scale = Math.min(1, PORTRAIT_MAX_DIMENSION / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', PORTRAIT_JPEG_QUALITY));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

if (uploadInput) {
  uploadInput.addEventListener('change', async () => {
    const file = uploadInput.files && uploadInput.files[0];
    uploadInput.value = '';
    if (!file) return;
    try {
      const resizedDataUrl = await resizeImageFile(file);
      if (dataInput) {
        dataInput.value = resizedDataUrl;
        // persistence.js escuta 'input' globalmente para disparar o autosave;
        // como setamos .value programaticamente (fora de um <input> de texto
        // digitado), precisamos disparar o evento manualmente.
        dataInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      syncPortraitPreview();
    } catch (err) {
      console.error('Erro ao processar imagem do retrato:', err);
    }
  });
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    if (dataInput) dataInput.value = '';
    syncPortraitPreview();
  });
}

// Mantém o campo "Nome" da ficha (identidade) em sincronia com o nome
// exibido no topo, e vice-versa, para não haver dois nomes divergentes.
const identityNameInput = document.getElementById('name');
if (nameInput && identityNameInput) {
  nameInput.addEventListener('input', () => {
    identityNameInput.value = nameInput.value;
  });
  identityNameInput.addEventListener('input', () => {
    nameInput.value = identityNameInput.value;
  });
}

syncPortraitPreview();
