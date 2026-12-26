'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const accepts = file => file && ['image/jpeg','image/png','image/webp'].includes(file.type) &&
    file.size > 0 && file.size <= 25 * 1024 * 1024;

  async function share(blob) {
    try {
      const data = {files:[new File([blob], '놀화상기.png', {type:'image/png'})]};
      if (!navigator.share || !navigator.canShare?.(data)) return 'fallback';
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      return error.name === 'AbortError' ? 'cancel' : 'fallback';
    }
  }

  function bind({snapshot, download, loadPhoto, notify}) {
    const picker = byId('photoFile');
    const fallback = byId('shareOptions');
    let pending = null;
    let printing = null;
    byId('photoOpen').onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file) return;
      if (!accepts(file)) return notify('25MB 이하의 JPG, PNG, WebP 사진을 선택하세요');
      let bitmap;
      try {
        picker.disabled = true;
        bitmap = await createImageBitmap(file);
        const {width, height} = bitmap;
        if (!width || !height || width * height > 64000000)
          return notify('사진이 너무 큽니다. 6400만 화소 이하로 줄여 주세요');
        const ratio = Math.min(1,4096 / Math.max(width,height));
        const photo = document.createElement('canvas');
        photo.width = Math.max(1,Math.round(width * ratio));
        photo.height = Math.max(1,Math.round(height * ratio));
        photo.getContext('2d').drawImage(bitmap,0,0,photo.width,photo.height);
        loadPhoto(photo);
      } catch {
        notify('사진을 열지 못했습니다. 다른 JPG, PNG, WebP 파일을 선택하세요');
      } finally {
        bitmap?.close();
        picker.disabled = false;
      }
    };
    const shareButton = byId('shareScreen');
    shareButton.onclick = async () => {
      if (pending) return;
      const canvas = snapshot();
      if (!canvas) return;
      shareButton.disabled = true;
      try {
        pending = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
        if (!pending) return notify('공유할 이미지를 만들 수 없습니다');
        if (await share(pending) === 'fallback') {
          byId('copyScreen').hidden = !(navigator.clipboard?.write && window.ClipboardItem);
          fallback.showModal();
        } else pending = null;
      } catch {
        pending = null;
        notify('공유할 수 없습니다. 저장을 이용하세요');
      } finally {
        shareButton.disabled = false;
      }
    };
    fallback.onclose = () => {
      pending = null;
      byId('copyError').hidden = true;
    };
    byId('copyScreen').onclick = async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({'image/png':pending})]);
        fallback.close();
        notify('이미지를 복사했습니다. 원하는 곳에 붙여넣으세요');
      } catch {
        byId('copyError').hidden = false;
      }
    };
    byId('shareSave').onclick = () => {
      download(pending);
      fallback.close();
    };

    function prepare() {
      if (printing) return true;
      printing = snapshot(true);
      if (!printing) return false;
      printing.id = 'printFrame';
      document.body.append(printing);
      document.body.setAttribute('data-printing','');
      return true;
    }
    function cleanup() {
      printing?.remove();
      printing = null;
      document.body.removeAttribute('data-printing');
    }
    byId('printScreen').onclick = () => {
      if (!prepare()) return;
      try { window.print(); }
      catch { cleanup(); notify('인쇄창을 열 수 없습니다. PNG로 저장해 주세요'); }
    };
    window.addEventListener('beforeprint',prepare);
    window.addEventListener('afterprint',cleanup);
  }
  window.classroomMaterials = {bind, accepts, share};
})();
