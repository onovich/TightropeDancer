import { GAME_CONFIG } from '../../data/gameConfig.js';

export function createTightropeGame(elements, config = GAME_CONFIG) {
    const { canvas, scoreDisplay, healthDisplay, balanceDisplay, gameOver, gameOverText, restartButton } = elements;

        const ctx = canvas.getContext('2d');
        let width, height;

        // 游戏状态
        let gameState = 'START'; // START, PLAYING, GAMEOVER
        let score = 0;
        let frameCount = 0;
        let lastTime = 0;
        
        // 常量
        const { GRAVITY, ROPE_Y_RATIO } = config;

        function resize() {
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = width;
            canvas.height = height;
        }
        window.addEventListener('resize', resize);
        resize();

        // 键盘输入状态
        const keys = {
            ArrowLeft: false,
            ArrowRight: false,
            ArrowUp: false,
            Space: false,
            KeyA: false,
            KeyD: false,
            KeyW: false
        };

        const handleKeyDown = (e) => {
            if (keys.hasOwnProperty(e.code)) {
                keys[e.code] = true;
            }
            if ((e.code === 'ArrowUp' || e.code === 'Space' || e.code === 'KeyW') && gameState === 'PLAYING') {
                player.jump();
            }
        };
        const handleKeyUp = (e) => {
            if (keys.hasOwnProperty(e.code)) {
                keys[e.code] = false;
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);

        // 通用渲染设置 (Bloom)
        function setBloom(color = '#fff', blur = 10) {
            ctx.shadowBlur = blur;
            ctx.shadowColor = color;
            ctx.strokeStyle = color;
            ctx.fillStyle = color;
        }
        function clearBloom() {
            ctx.shadowBlur = 0;
        }

        class Rope {
            constructor() {
                this.segments = 40; // 质点数量
                this.points = [];
                this.springK = 0.15; 
                this.damping = 0.85; // 阻尼
                this.restLength = 0;
                this.isBroken = false;
                this.breakIndex = -1; // 新增：记录断裂点
                
                // 崩断机制
                this.overloadTimer = 0;
                this.maxOverloadTime = 120; // 过载多少帧后断裂
                this.isFlashing = false;
                
                this.weights = []; // 新增：用于记录每帧施加的重量

                this.init();
            }

            init() {
                this.points = [];
                this.isBroken = false;
                this.breakIndex = -1;
                this.overloadTimer = 0;
                this.isFlashing = false;
                this.weights = []; // 初始化清空重量
                
                let segmentWidth = width / this.segments;
                this.restLength = segmentWidth;
                let startY = height * ROPE_Y_RATIO;

                for (let i = 0; i <= this.segments; i++) {
                    this.points.push({
                        x: i * segmentWidth,
                        y: startY,
                        vy: 0,
                        mass: 1,
                        locked: i === 0 || i === this.segments // 固定两端
                    });
                }
            }

            update() {
                let startY = height * ROPE_Y_RATIO;
                let totalDisplacement = 0; // 用于计算是否过载

                // --- 核心物理参数重调 ---
                // 模拟两端有无形的手拉扯的张力
                const baseTension = 0.05; 
                // 质点间的弹簧力，维持线体连续性
                const springK = 0.15;     
                // 阻尼 (核心衰变曲线)
                const damping = 0.85;     

                // 更新质点位置 (使用带有弹簧力的 Euler 积分)
                for (let i = 0; i <= this.segments; i++) {
                    let p = this.points[i];
                    
                    if (p.locked) {
                        p.y = startY; 
                        continue;
                    }

                    let forceY = 0;
                    
                    // 1. 整体基准张力（没断开时才把质点往基准水平线上拉，断了就只有重力）
                    if (!this.isBroken) {
                        forceY = (startY - p.y) * baseTension; 
                    } else {
                        // 断裂后，失去水平支撑张力，仅受重力拉扯产生猛烈下坠垂落
                        forceY = p.mass * GRAVITY * 2; 
                    }
                    
                    // 2. 相邻质点弹簧力（维持细线的连续性和局部韧性）
                    let prev = this.points[i - 1];
                    let next = this.points[i + 1];

                    // 如果断裂，切断断点处的弹簧联系
                    if (this.isBroken) {
                        if (i === this.breakIndex) next = null;
                        if (i === this.breakIndex + 1) prev = null;
                    }

                    if (prev) forceY += (prev.y - p.y) * springK;
                    if (next) forceY += (next.y - p.y) * springK;

                    // 3. 施加物体持续下压的重量 
                    if (!this.isBroken) {
                        let segWidth = width / this.segments;
                        for (let w of this.weights) {
                            let wIndex = w.x / segWidth;
                            let dist = Math.abs(i - wIndex);
                            if (dist < 4) { // 影响重物正下方及周围的局部范围
                                let distribution = (4 - dist) / 4; // 越靠近中心受力越大
                                forceY += w.mass * GRAVITY * distribution; 
                            }
                        }
                    }

                    p.vy += forceY / p.mass;
                    p.vy *= damping;
                    p.y += p.vy;

                    if (!this.isBroken) {
                        totalDisplacement += Math.abs(p.y - startY);
                    }
                }

                this.weights = []; // 清空当前帧的重量记录，准备下一帧

                // 崩断逻辑
                if (!this.isBroken) {
                    // 放宽容错：增大过载形变阈值，一两个怪不再直接压断
                    let overloadThreshold = this.segments * 35; 
                    if (totalDisplacement > overloadThreshold) {
                        this.overloadTimer++;
                        this.isFlashing = (Math.floor(frameCount / 5) % 2 === 0);
                        if (this.overloadTimer > this.maxOverloadTime) {
                            this.break();
                        }
                    } else {
                        // 如果负荷减轻（比如玩家跳起），超快速恢复计时器，提供挽救手段
                        this.overloadTimer = Math.max(0, this.overloadTimer - 4);
                        if (this.overloadTimer === 0) this.isFlashing = false;
                    }
                }
            }

            break() {
                this.isBroken = true;
                this.breakIndex = Math.floor(this.segments / 2); // 设定在中间断裂
                
                // 断开瞬间，给断点处施加一个强烈的向上炸开的反弹力，模拟细绳紧绷断裂的回弹
                this.points[this.breakIndex].vy -= 15;
                this.points[this.breakIndex + 1].vy -= 15;
            }

            // 获取细线上某一点的 Y 坐标
            getYAtX(x) {
                if (x < 0) return this.points[0].y;
                if (x >= width) return this.points[this.segments].y;
                
                let segmentWidth = width / this.segments;
                let index = Math.floor(x / segmentWidth);
                let t = (x % segmentWidth) / segmentWidth;
                
                if (index >= this.segments) return this.points[this.segments].y;
                
                let p1 = this.points[index];
                let p2 = this.points[index + 1];
                
                // 线性插值
                return p1.y + (p2.y - p1.y) * t;
            }

            // 获取细线上某一点的速度 (用于给玩家附加弹力)
            getVyAtX(x) {
                 if (x < 0 || x >= width) return 0;
                 let segmentWidth = width / this.segments;
                 let index = Math.floor(x / segmentWidth);
                 if (index >= this.segments) return 0;
                 return this.points[index].vy;
            }

            // 新增：向钢丝施加持续的重量（用于站在上面的物体）
            addWeight(x, mass) {
                if (this.isBroken) return;
                this.weights.push({x, mass});
            }

            // 向钢丝施加瞬间冲量（用于高处跳跃落地）
            applyImpulse(x, impulse) {
                if (this.isBroken) return;
                let segmentWidth = width / this.segments;
                let wIndex = x / segmentWidth;
                
                // 将瞬间冲量平滑分布到落点附近的几个质点，产生局部的涟漪震动
                for (let i = 1; i < this.segments; i++) {
                    let dist = Math.abs(i - wIndex);
                    if (dist < 4) { // 扩大缓冲范围
                        // 引入力量空间衰变曲线：使用平滑的二次衰减来分散力量，避免局部受力过激
                        let distribution = Math.pow((4 - dist) / 4, 2);
                        this.points[i].vy += impulse * distribution;
                    }
                }
            }

            draw() {
                if (this.isFlashing) {
                    setBloom('#ff3333', 15);
                    ctx.strokeStyle = '#ff3333';
                } else {
                    setBloom('rgba(255, 255, 255, 0.5)', 8);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
                }

                ctx.lineWidth = 1.5;
                
                if (!this.isBroken) {
                    // 未断裂，绘制完整光滑的连接曲线
                    ctx.beginPath();
                    ctx.moveTo(this.points[0].x, this.points[0].y);
                    
                    for (let i = 1; i < this.segments; i++) {
                        let xc = (this.points[i].x + this.points[i + 1].x) / 2;
                        let yc = (this.points[i].y + this.points[i + 1].y) / 2;
                        ctx.quadraticCurveTo(this.points[i].x, this.points[i].y, xc, yc);
                    }
                    ctx.lineTo(this.points[this.segments].x, this.points[this.segments].y);
                    ctx.stroke();
                } else {
                    // 断裂后，物理层面已分家，绘制两段分别垂落的半段残线
                    // 1. 左侧一半 (墙壁到中间断点)
                    ctx.beginPath();
                    ctx.moveTo(this.points[0].x, this.points[0].y);
                    for (let i = 1; i < this.breakIndex; i++) {
                        let xc = (this.points[i].x + this.points[i + 1].x) / 2;
                        let yc = (this.points[i].y + this.points[i + 1].y) / 2;
                        ctx.quadraticCurveTo(this.points[i].x, this.points[i].y, xc, yc);
                    }
                    ctx.lineTo(this.points[this.breakIndex].x, this.points[this.breakIndex].y);
                    ctx.stroke();

                    // 2. 右侧一半 (中间断点到右侧墙壁)
                    ctx.beginPath();
                    ctx.moveTo(this.points[this.breakIndex + 1].x, this.points[this.breakIndex + 1].y);
                    for (let i = this.breakIndex + 1; i < this.segments; i++) {
                        let xc = (this.points[i].x + this.points[i + 1].x) / 2;
                        let yc = (this.points[i].y + this.points[i + 1].y) / 2;
                        ctx.quadraticCurveTo(this.points[i].x, this.points[i].y, xc, yc);
                    }
                    ctx.lineTo(this.points[this.segments].x, this.points[this.segments].y);
                    ctx.stroke();
                }
                
                clearBloom();
        }
    }

    class Player {
        constructor() {
            this.x = width * 0.3;
            this.y = 0;
            this.vy = 0;
            this.radius = 15; // 抽象为主体的半径
            this.isGrounded = false;
            this.health = 3;
            this.mass = 5;
            
            // 平衡机制
            this.angle = 0; // 倾角，弧度
            this.angleVelocity = 0;
            this.maxAngle = Math.PI * 0.45; // 增大失衡阈值，约81度才会彻底跌倒
            
            this.invulnerableTimer = 0;
            this.isFalling = false; // 新增：是否处于正在跌落出屏幕的状态
        }

        init() {
            this.x = width * 0.3;
            this.y = height * 0.2;
            this.vy = 0;
            this.health = 3;
            this.angle = 0;
            this.angleVelocity = 0;
            this.isGrounded = false;
            this.isFalling = false;
            this.updateUI();
        }

        jump() {
            if (this.isGrounded && !rope.isBroken && !this.isFalling) {
                this.isGrounded = false;
                // 利用绳子的回弹力增加跳跃高度
                let ropeVy = rope.getVyAtX(this.x);
                // 只有当绳子向上运动时才给予额外弹力
                let bounceBoost = ropeVy < 0 ? Math.abs(ropeVy) * 1.5 : 0; 
                
                this.vy = -12 - bounceBoost; // 基础跳跃力度
                
                // 跳跃时稍微增加一点平衡难度作为惩罚，但马上会在更新里处理
                this.angleVelocity += (Math.random() - 0.5) * 0.05;
            }
        }

        hit(damage) {
            if (this.invulnerableTimer > 0 || this.isFalling) return;
            this.health -= damage;
            this.invulnerableTimer = 60; // 无敌帧
            this.angleVelocity += (Math.random() > 0.5 ? 1 : -1) * 0.08; // 受击增加失去平衡的风险
            this.updateUI();
            
            if (this.health <= 0) {
                this.startFall(); // 血量归零时触发物理跌落，而不是直接弹 Game Over
            }
        }

        // 新增：触发跌落动画状态
        startFall() {
            if (this.isFalling) return;
            this.isFalling = true;
            this.isGrounded = false; // 脱离钢丝
            this.vy = -3; // 表现出失足脚滑时稍微向上弹一下的错觉感
            this.angleVelocity = Math.sign(this.angle) * 0.15; // 掉落时加速翻滚
        }

        die() {
            if (gameState === 'GAMEOVER') return;
            gameState = 'GAMEOVER';
            gameOver.style.display = 'block';
            gameOverText.innerText = '跌落';
        }

        updateUI() {
            healthDisplay.innerText = `生命: ${Math.max(0, this.health)}`;
        }

        update() {
            if (gameState !== 'PLAYING') return;

            if (this.invulnerableTimer > 0) this.invulnerableTimer--;

            // 跌落状态接管
            if (this.isFalling) {
                // 彻底失衡后的自由落体翻滚，不再能被玩家控制
                this.vy += GRAVITY;
                this.y += this.vy;
                this.angle += this.angleVelocity; 
                
                // 只有完全掉出屏幕下方后，才弹出重新开始的UI
                if (this.y > height + 100) {
                    this.die();
                }
                return; // 直接 return，跳过一切移动、平衡与钢丝的互动计算
            }

            let ropeY = rope.getYAtX(this.x);
            let ropeVy = rope.getVyAtX(this.x);

            // 物理运动与碰撞状态更新
            if (!this.isGrounded) {
                // 在空中受重力影响
                this.vy += GRAVITY;
                this.y += this.vy;

                // 碰撞检测：与钢丝 (仅在下落且穿过钢丝时)
                if (this.vy > 0 && this.y + this.radius >= ropeY - 5 && this.y - this.vy + this.radius <= ropeY + 20) {
                    if (!rope.isBroken) {
                        this.isGrounded = true;
                        this.y = ropeY - this.radius;
                        
                        let appliedImpulse = Math.min(this.vy * this.mass * 0.08, 12);
                        rope.applyImpulse(this.x, appliedImpulse);
                        
                        this.vy = ropeVy; // 同步钢丝当前的垂直速度
                    }
                }
            } else {
                // 已经在钢丝上，紧贴钢丝运动
                if (!rope.isBroken) {
                    this.y = ropeY - this.radius;
                    this.vy = ropeVy;
                    rope.addWeight(this.x, this.mass); // 每帧持续施加重压
                } else {
                    this.isGrounded = false;
                }
            }

            // --- 移动与平衡控制 ---
            let moveSpeed = 3.5;
            let isMovingLeft = keys.ArrowLeft || keys.KeyA;
            let isMovingRight = keys.ArrowRight || keys.KeyD;

            // 1. 位置移动 (限定在屏幕边界范围内)
            if (isMovingLeft && this.x > 30) {
                this.x -= moveSpeed;
            }
            if (isMovingRight && this.x < width - 30) {
                this.x += moveSpeed;
            }

            // 2. 玩家主动平衡干预
            let balanceControl = 0.015;
            let isUserBalancing = false;

            if (isMovingLeft) {
                this.angleVelocity -= balanceControl;
                isUserBalancing = true;
            }
            if (isMovingRight) {
                this.angleVelocity += balanceControl;
                isUserBalancing = true;
            }

            // 3. 玩家主动防失衡保护 (软限制)
            let safeAngle = this.maxAngle * 0.65; 
            if (isUserBalancing) {
                if (this.angle > safeAngle && isMovingRight) {
                    this.angleVelocity -= balanceControl * 1.5; 
                } else if (this.angle < -safeAngle && isMovingLeft) {
                    this.angleVelocity += balanceControl * 1.5;
                }
            }

            // 4. 环境自平衡与失控摔倒机制
            if (Math.abs(this.angle) < this.maxAngle * 0.35) {
                // 小倾角时，系统会给予一个强力的回正辅助力，让平时走动很平稳
                this.angleVelocity -= this.angle * 0.03;
            } else {
                // 大倾角时（比如被敌人撞击），重力会产生加速倾倒的效应
                this.angleVelocity += Math.sign(this.angle) * 0.002;
            }
            
            // 阻尼
            this.angleVelocity *= 0.85;
            this.angle += this.angleVelocity;

            // 平衡UI更新
            let absAngle = Math.abs(this.angle);
            let balanceStr = '平衡: ';
            if(absAngle < 0.2) balanceStr += '|||';
            else if(absAngle < 0.5) balanceStr += '\\||';
            else balanceStr += '\\\\|';
            balanceDisplay.innerText = balanceStr;


            // --- 修改后的跌落判定 ---
            if (this.isGrounded && Math.abs(this.angle) > this.maxAngle) {
                // 【修改点】：只有踩在钢丝上且彻底失衡，才会触发滑倒坠落
                this.startFall();
            } else if (this.y > height + 100) {
                // 掉出屏幕（例如钢丝断裂时）直接触发死亡结算
                this.die();
            }
        }

        draw() {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.angle);

            // 闪烁效果 (受伤)
            if (this.invulnerableTimer > 0 && Math.floor(frameCount / 5) % 2 === 0) {
                ctx.globalAlpha = 0.5;
            }

            setBloom('#fff', 10);
            
            // 绘制极简小人
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            
            // 轮子
            ctx.beginPath();
            ctx.arc(0, this.radius - 5, 8, 0, Math.PI * 2);
            ctx.stroke();

            // 身体
            ctx.beginPath();
            ctx.moveTo(0, this.radius - 13);
            ctx.lineTo(0, -10);
            ctx.stroke();

            // 头部
            ctx.beginPath();
            ctx.arc(0, -15, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#fff';
            ctx.fill();

            // 平衡杆
            ctx.beginPath();
            ctx.moveTo(-30, -5);
            ctx.lineTo(30, -5);
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(255,255,255,0.7)';
            ctx.stroke();

            ctx.restore();
            clearBloom();
        }
    }

    class Entity {
            constructor(type) {
                this.type = type; // 'roller', 'enemy', 'spark'
                this.x = width + 50;
                this.active = true;
                this.markedForDeletion = false;
                
                if (type === 'roller') {
                    // 滚筒，重，踩踏可破坏
                    this.radius = 30 + Math.random() * 20;
                    this.y = 0; // 稍后根据钢丝计算
                    this.speed = 1.5 + Math.random();
                    this.mass = this.radius * 0.5;
                    this.hp = 3; // 踩3次破坏
                } else if (type === 'enemy') {
                    // 普通敌人，在线上走
                    this.radius = 12;
                    this.y = 0;
                    this.speed = 2 + Math.random() * 1.5;
                    this.mass = 3;
                } else if (type === 'spark') {
                    // 火花，快，致命，不影响钢丝物理
                    this.radius = 4;
                    this.y = 0;
                    this.speed = 6 + Math.random() * 3;
                    this.mass = 0; 
                }
            }

            update() {
                this.x -= this.speed;

                if (this.x < -100) {
                    this.markedForDeletion = true;
                }

                // 确定 Y 坐标 (跟随钢丝，除非是火花可能稍微飘动)
                let ropeY = rope.getYAtX(this.x);
                
                if (this.type === 'spark') {
                    // 火花贴着线走，可能有轻微上下起伏
                    this.y = ropeY - 5 + Math.sin(frameCount * 0.2) * 5;
                } else {
                    this.y = ropeY - this.radius;
                    // 对钢丝施加持续重量
                    if (!rope.isBroken) {
                        rope.addWeight(this.x, this.mass);
                    }
                }

                // 碰撞检测
                if (this.active && player.health > 0 && gameState === 'PLAYING') {
                    let dx = this.x - player.x;
                    let dy = this.y - player.y;
                    let dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist < this.radius + player.radius) {
                        this.handleCollision();
                    }
                }
            }

            handleCollision() {
                if (this.type === 'roller') {
                    // 如果玩家在它上面（且正在下落），算作踩踏
                    if (player.vy > 0 && player.y < this.y - this.radius * 0.5) {
                        this.hp--;
                        player.vy = -10; // 踩踏反弹
                        // 添加一点视觉反馈
                        setBloom('#fff', 20);
                        ctx.beginPath();
                        ctx.arc(this.x, this.y, this.radius * 1.5, 0, Math.PI*2);
                        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
                        ctx.stroke();
                        clearBloom();

                        if (this.hp <= 0) {
                            this.markedForDeletion = true;
                            score += 50;
                        }
                    } else {
                        // 侧面撞击
                        player.hit(1);
                        this.active = false; // 撞过一次就不再判定
                    }
                } else if (this.type === 'enemy') {
                    player.hit(1);
                    this.active = false;
                } else if (this.type === 'spark') {
                    // 火花即死
                    player.hit(999);
                }
            }

            draw() {
                if (this.type === 'roller') {
                    setBloom('rgba(255, 255, 255, 0.3)', 15);
                    ctx.strokeStyle = '#fff';
                    ctx.fillStyle = '#050505';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    
                    // 内部纹理，表示它的厚重
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius * 0.6, 0, Math.PI * 2);
                    ctx.stroke();
                    // 显示HP
                    ctx.fillStyle = '#fff';
                    ctx.font = '12px Arial';
                    ctx.textAlign = 'center';
                    ctx.fillText(this.hp, this.x, this.y + 4);

                } else if (this.type === 'enemy') {
                    setBloom('rgba(255, 100, 100, 0.5)', 10);
                    ctx.strokeStyle = '#ff8888';
                    ctx.beginPath();
                    ctx.moveTo(this.x - 10, this.y + 10);
                    ctx.lineTo(this.x, this.y - 15);
                    ctx.lineTo(this.x + 10, this.y + 10);
                    ctx.closePath();
                    ctx.stroke();
                } else if (this.type === 'spark') {
                    setBloom('#ff0000', 15);
                    ctx.fillStyle = '#ff3333';
                    ctx.beginPath();
                    // 菱形火花
                    ctx.moveTo(this.x, this.y - 8);
                    ctx.lineTo(this.x + 4, this.y);
                    ctx.lineTo(this.x, this.y + 8);
                    ctx.lineTo(this.x - 4, this.y);
                    ctx.fill();
                }
                clearBloom();
            }
        }

        let animationFrameId = null;
        let rope;
        let player;
        let entities = [];
        let spawnTimer = 0;

        function initGame() {
            rope = new Rope();
            player = new Player();
            player.init();
            entities = [];
            score = 0;
            frameCount = 0;
            spawnTimer = 0;
            scoreDisplay.innerText = `距离: 0`;
        }

        function startGame() {
            gameOver.style.display = 'none';
            initGame();
            gameState = 'PLAYING';
            if(!lastTime) {
               lastTime = performance.now();
               animationFrameId = requestAnimationFrame(gameLoop);
            }
        }

        function spawnEntities() {
            spawnTimer++;
            
            // 随着时间推移，生成频率增加
            let difficulty = Math.min(1, frameCount / 3600); // 约1分钟达到最大难度
            let spawnRate = 120 - (difficulty * 60);

            if (spawnTimer > spawnRate) {
                spawnTimer = 0;
                let rand = Math.random();
                if (rand < 0.2) {
                    // 20% 概率生成滚筒
                    entities.push(new Entity('roller'));
                } else if (rand < 0.3) {
                    // 10% 概率生成致命火花
                    entities.push(new Entity('spark'));
                } else {
                    // 70% 概率生成普通敌人
                    entities.push(new Entity('enemy'));
                }
            }
        }

        function update() {
            if (gameState === 'PLAYING') {
                frameCount++;
                if (frameCount % 10 === 0) {
                    score++;
                    scoreDisplay.innerText = `距离: ${score}`;
                }

                spawnEntities();
            }

            rope.update();
            player.update();

            // 更新实体，过滤掉标记删除的
            for (let i = entities.length - 1; i >= 0; i--) {
                let entity = entities[i];
                entity.update();
                if (entity.markedForDeletion) {
                    entities.splice(i, 1);
                }
            }
        }

        function draw() {
            // 清除画布并应用残影效果 (极简风格的拖尾)
            ctx.fillStyle = 'rgba(5, 5, 5, 0.4)';
            ctx.fillRect(0, 0, width, height);

            rope.draw();
            
            // 绘制实体
            entities.forEach(entity => entity.draw());
            
            player.draw();
        }

        function gameLoop(timestamp) {
            // 简单的固定步长更新，避免帧率波动导致物理不稳定
            // 但为了流畅，渲染是按帧来的
            let deltaTime = timestamp - lastTime;
            lastTime = timestamp;

            update();
            draw();

            animationFrameId = requestAnimationFrame(gameLoop);
        }

        // 初始化但不开始，展示开始画面
        initGame();
        draw(); 
        
        // 修改初始文本
        gameOverText.innerText = '钢丝舞者';
        restartButton.innerText = '开始';
        gameOver.style.display = 'block';

    

        restartButton.addEventListener('click', startGame);

        return {
            start: startGame,
            destroy() {
                window.removeEventListener('resize', resize);
                window.removeEventListener('keydown', handleKeyDown);
                window.removeEventListener('keyup', handleKeyUp);
                restartButton.removeEventListener('click', startGame);
                if (animationFrameId) {
                    cancelAnimationFrame(animationFrameId);
                }
            },
        };
}
