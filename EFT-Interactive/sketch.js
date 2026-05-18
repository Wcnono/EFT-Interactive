let video;
let holistic;
let myResults = null;

// --- ⚙️ EFT 核心数据结构 ---
let currentStep = 0; 
let tapCount = 0;    
let hasLifted = true; 
const TARGET_TAPS = 7; // 标准EFT每个穴位敲击 5-7 次即可，这里设为 7 次

// 9个穴位在 MediaPipe 中的最佳特征点编号
const EFT_LANDMARKS = [
  { name: "手刀点 (手掌侧面)", id: 20, type: "hand" }, // 暂用右手小指指尖隐喻，靠近左手
  { name: "眉头穴 (眉毛内侧)", id: 65, type: "face" },
  { name: "眼侧穴 (眼角外侧)", id: 139, type: "face" },
  { name: "眼下穴 (眼睛下方)", id: 143, type: "face" },
  { name: "人中穴 (鼻子下方)", id: 164, type: "face" },
  { name: "下巴穴 (嘴唇下方)", id: 18, type: "face" },
  { name: "锁骨穴 (下巴正下方)", id: 152, type: "face" }, // 面部最低点，引导手部下移
  { name: "嘴角穴 (替代标准腋下)", id: 61, type: "face" },  // 针对摄像头视野优化
  { name: "头顶穴 (百会穴)", id: 10, type: "face" }     // 面部最顶端
];

function setup() {
  createCanvas(windowWidth, windowHeight);
  
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  holistic = new Holistic({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
  });

  holistic.setOptions({
    modelComplexity: 1,
    smoothLandmarks: true,
    refineFaceLandmarks: true,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });

  holistic.onResults((results) => {
    myResults = results;
  });

  const camera = new Camera(video.elt, {
    onFrame: async () => {
      await holistic.send({ image: video.elt });
    },
    width: 640,
    height: 480
  });
  camera.start();
}

function draw() {
  background(18, 18, 18); // 保持干净无浮夸特效的深色底
  
  // 1. 计算居中对齐的坐标偏移
  let offsetX = (width - 640) / 2;
  let offsetY = (height - 480) / 2;
  
  // 2. 渲染镜像摄像头（用户像在照镜子）
  push();
  translate(width, 0);
  scale(-1, 1);
  image(video, offsetX, offsetY, 640, 480);
  pop();
  
  // 3. 绘制静态和文本 UI 引导
  drawUI();

  if (myResults) {
    let fingerX = null;
    let fingerY = null;

    // 4. 获取右手食指指尖 (Hands 8号点)
    if (myResults.rightHandLandmarks) {
      let fingerPoint = myResults.rightHandLandmarks[8];
      fingerX = (1 - fingerPoint.x) * 640 + offsetX;
      fingerY = fingerPoint.y * 480 + offsetY;
      
      // 指尖红点（提示作用）
      fill(255, 100, 100);
      noStroke();
      ellipse(fingerX, fingerY, 12, 12);
    }

    // 5. 动态动态计算容错尺子 (用双眼间距作为参考物)
    let dynamicThreshold = 60; // 默认容错距离（像素）
    if (myResults.faceLandmarks) {
      let p1 = myResults.faceLandmarks[33];  // 左眼角
      let p2 = myResults.faceLandmarks[263]; // 右眼角
      let p1x = (1 - p1.x) * 640 + offsetX;
      let p1y = p1.y * 480 + offsetY;
      let p2x = (1 - p2.x) * 640 + offsetX;
      let p2y = p2.y * 480 + offsetY;
      let eyeDist = dist(p1x, p1y, p2x, p2y);
      
      // 关键优化：将碰撞箱半径设为眼距的 0.65 倍。脸近圈大，脸远圈小！
      dynamicThreshold = eyeDist * 0.65; 
    }

    // 6. 执行 9 大穴位状态机逻辑
    if (currentStep < EFT_LANDMARKS.length) {
      let currentTarget = EFT_LANDMARKS[currentStep];
      let targetX = null;
      let targetY = null;

      // 如果当前目标点在面部
      if (currentTarget.type === "face" && myResults.faceLandmarks) {
        let holePoint = myResults.faceLandmarks[currentTarget.id];
        targetX = (1 - holePoint.x) * 640 + offsetX;
        targetY = holePoint.y * 480 + offsetY;
      } 
      // 如果当前目标点在手部（如第一步手刀点）
      else if (currentTarget.type === "hand" && myResults.leftHandLandmarks) {
        let holePoint = myResults.leftHandLandmarks[currentTarget.id];
        targetX = (1 - holePoint.x) * 640 + offsetX;
        targetY = holePoint.y * 480 + offsetY;
      } 
      // 特殊情况：如果手刀点未检测到左手，暂用面部左侧外缘替代，防止卡关
      else if (currentTarget.type === "hand" && myResults.faceLandmarks) {
        let holePoint = myResults.faceLandmarks[234]; 
        targetX = (1 - holePoint.x) * 640 + offsetX;
        targetY = holePoint.y * 480 + offsetY;
      }

      // 7. 渲染当前的穴位绿色提示圈
      if (targetX && targetY) {
        noFill();
        stroke(100, 255, 100, 180);
        strokeWeight(2);
        // 绿圈的大小也会随着你离镜头的远近而自动放大缩小！
        ellipse(targetX, targetY, dynamicThreshold * 0.5, dynamicThreshold * 0.5); 

        // 8. 精准物理判定
        if (fingerX && fingerY) {
          let d = dist(fingerX, fingerY, targetX, targetY);
          
          // 靠近判定：进入动态碰撞箱
          if (d < dynamicThreshold * 0.4 && hasLifted) {
            tapCount++;
            hasLifted = false; // 锁死
            
            if (tapCount >= TARGET_TAPS) {
              currentStep++;
              tapCount = 0; // 顺利通关，清零进入下一步
            }
          }
          
          // 离开判定：手抬起，解锁下一次
          if (d > dynamicThreshold * 0.6) {
            hasLifted = true;
          }
        }
      }
    }
  }
}

// --- 📝 干净、富有仪式感的文字 UI 渲染 ---
function drawUI() {
  // 左侧面板背景背景框
  fill(30, 30, 30, 200);
  noStroke();
  rect(30, 30, 320, 200, 12);

  fill(255);
  textAlign(LEFT, TOP);
  
  if (currentStep < EFT_LANDMARKS.length) {
    // 标题
    textSize(16);
    fill(150);
    text("EFT 情绪释放疗法引导", 50, 50);
    
    // 当前步骤
    textSize(22);
    fill(255);
    text("当前步骤: " + (currentStep + 1) + "/9", 50, 80);
    
    // 穴位名字
    textSize(18);
    fill(100, 255, 100);
    text("请轻敲: " + EFT_LANDMARKS[currentStep].name, 50, 115);
    
    // 计数提示
    textSize(16);
    fill(200);
    text("已敲击: " + tapCount + " / " + TARGET_TAPS + " 次", 50, 150);
    
    // 极简进度条
    fill(60);
    rect(50, 185, 280, 8, 4);
    fill(100, 255, 100);
    let w = map(tapCount, 0, TARGET_TAPS, 0, 280);
    rect(50, 185, w, 8, 4);
    
  } else {
    // 9步全部做完的结束语
    textSize(16);
    fill(150);
    text("EFT 情绪释放疗法引导", 50, 50);
    
    textSize(24);
    fill(100, 255, 100);
    text("✨ 释放完成", 50, 90);
    
    textSize(14);
    fill(180);
    text("你已成功完成一轮身体能量重塑。", 50, 140);
    text("请闭上眼睛，深深地吸气……呼气……", 50, 165);
  }
}