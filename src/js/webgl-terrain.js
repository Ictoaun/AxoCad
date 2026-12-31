    // This option is local to the running viewer. A project cannot turn on
    // WebGL or alter the receiving machine's rendering preferences.
    let terrainGPU=null, preferGPU=false;
    function setTerrainBackend(text){
      const label=document.getElementById("terrain-backend");
      if(label.textContent!==text)label.textContent=text;
    }
    function disableTerrainGPU(){
      preferGPU=false;
      document.getElementById("chk-terrain-gpu").checked=false;
      if(terrainGPU){
        const {gl,vertices,elements,image,program}=terrainGPU;
        gl.deleteBuffer(vertices);gl.deleteBuffer(elements);
        gl.deleteTexture(image);gl.deleteProgram(program);
        terrainGPU=null;
      }
      setTerrainBackend("Canvas");
    }

    function createTerrainGPU(){
      const surface=document.createElement("canvas");
      const gl=surface.getContext("webgl2",{alpha:true,depth:true,antialias:true,premultipliedAlpha:true});
      if(!gl)throw new Error("WebGL 2 unavailable");
      const compile=(type,source)=>{
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
        return shader;
      };
      const program=gl.createProgram();
      const vert=compile(gl.VERTEX_SHADER,`#version 300 es
        layout(location=0) in vec3 xyz;
        uniform mat3 view;
        uniform vec2 offset;
        out vec2 uv;
        void main(){
          gl_Position=vec4(view*xyz+vec3(offset,0.),1.);
          uv=xyz.xy*.01+.5;
        }`);
      const frag=compile(gl.FRAGMENT_SHADER,`#version 300 es
        precision highp float;
        uniform sampler2D plan;
        in vec2 uv;
        out vec4 color;
        void main(){
          vec2 size=vec2(textureSize(plan,0));
          color=texture(plan,(uv*(size-1.)+.5)/size);
        }`);
      gl.attachShader(program,vert);gl.attachShader(program,frag);
      gl.linkProgram(program);gl.deleteShader(vert);gl.deleteShader(frag);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const vertices=gl.createBuffer(),elements=gl.createBuffer(),image=gl.createTexture();
      gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
      gl.bindTexture(gl.TEXTURE_2D,image);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      // Grid triangles are clockwise after the view's Y flip.
      gl.frontFace(gl.CW);gl.enable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);
      surface.addEventListener("webglcontextlost",()=>{
        if(terrainGPU?.gl!==gl)return;
        terrainGPU=null;disableTerrainGPU();scheduleScene();
        showToast("WebGL context lost. Continuing with Canvas.");
      });
      return {gl,surface,vertices,elements,image,program,
        view:gl.getUniformLocation(program,"view"),offset:gl.getUniformLocation(program,"offset"),
        limit:gl.getParameter(gl.MAX_TEXTURE_SIZE)};
    }

    function paintWebGLTerrain(target,mesh,texture,{W,H,cx,cy,unitScale}){
      try{
        const gpu=terrainGPU??=createTerrainGPU();
        const {surface,gl}=gpu;
        const width=canvas.width,height=canvas.height;
        if(texture.size>gpu.limit||width*height>8388608)return false;
        if(surface.width!==width||surface.height!==height){
          surface.width=width;surface.height=height;
        }
        if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)throw Error("WebGL surface unavailable");
        if(gpu.mesh!==mesh){
          gl.bufferData(gl.ARRAY_BUFFER,mesh.xyz,gl.STATIC_DRAW);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
          gpu.mesh=mesh;
          let maxZ=0;
          for(let i=2;i<mesh.xyz.length;i+=3)maxZ=Math.max(maxZ,Math.abs(mesh.xyz[i]));
          gpu.depthSpan=128+maxZ;
        }
        if(gpu.source!==texture.tex||gpu.sourceKey!==cachedTerrainTexKey){
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,texture.tex);
          gpu.source=texture.tex;gpu.sourceKey=cachedTerrainTexKey;
        }
        // Project the three basis vectors with the same camera as the labels
        // and buildings. A larger camera depth is closer to the viewer.
        const matrix=[];
        for(const axis of [[1,0,0],[0,1,0],[0,0,1]]){
          const p=project3D(...axis);
          matrix.push(2*p.x*unitScale/W,-2*p.y*unitScale/H,-p.depth/gpu.depthSpan);
        }
        gl.viewport(0,0,width,height);
        gl.uniformMatrix3fv(gpu.view,false,matrix);
        gl.uniform2f(gpu.offset,2*cx/W-1,1-2*cy/H);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_INT,0);
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error("WebGL draw failed");
        target.save();
        try{target.setTransform(1,0,0,1,0,0);target.drawImage(surface,0,0);}
        finally{target.restore();}
        renderStats.gpuBatches++;
        setTerrainBackend("WebGL 2");
        return true;
      }catch(error){
        disableTerrainGPU();
        showToast("WebGL 2 unavailable. Continuing with Canvas.");
        return false;
      }
    }
