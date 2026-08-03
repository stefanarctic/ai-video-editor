const video = document.querySelector('video');
const rangeSlider = document.querySelector('input[type="range"]');
let isDragging = false;

const setSliderBounds = () => {
    rangeSlider.min = 0;
    rangeSlider.max = video.duration || 0;
    rangeSlider.step = 'any';
    rangeSlider.value = video.currentTime || 0;
};

const updateSliderFromVideo = () => {
    if (!isDragging) {
        rangeSlider.value = video.currentTime;
    }
    window.requestAnimationFrame(updateSliderFromVideo);
};

video.addEventListener('loadedmetadata', () => {
    video.width = video.videoWidth;
    video.height = video.videoHeight;
    setSliderBounds();
});

video.addEventListener('click', () => {
    video.paused ? video.play() : video.pause();
});

rangeSlider.addEventListener('pointerdown', () => {
    isDragging = true;
});

rangeSlider.addEventListener('input', () => {
    const time = parseFloat(rangeSlider.value);
    if (!Number.isNaN(time)) {
        video.currentTime = time;
    }
});

document.addEventListener('pointerup', () => {
    isDragging = false;
});

document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
        e.preventDefault();
        video.paused ? video.play() : video.pause();
    }
});

window.addEventListener('load', () => {
    setSliderBounds();
    window.requestAnimationFrame(updateSliderFromVideo);
});