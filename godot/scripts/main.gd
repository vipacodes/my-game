extends Node3D

## ArenaHub Penalty 3D — playable graybox prototype.
##
## Controls:
##   Touch/mouse: drag to aim, drag farther for more power, release to shoot.
##   Keyboard: arrow keys aim, hold Space to charge, release to shoot.
##   Enter / R: next kick after a result / reset the match score.
##
## This scene is intentionally procedural so the project has no external art
## dependencies. Swap the graybox meshes for imported GLB models, PBR materials,
## animations and audio when the visual pass begins.

const GOAL_WIDTH := 7.32
const GOAL_HEIGHT := 2.44
const BALL_START := Vector3(0.0, 0.11, 11.0)
const AIM_LIMIT := 0.22

@onready var camera: Camera3D = $Camera3D
@onready var keeper = $Keeper
@onready var ball: Node3D = $Ball
@onready var aim_marker: Node3D = $AimMarker

var phase := "ready"
var score := 0
var shots := 0
var goals := 0

var aim := Vector2(0.5, 0.55)
var power := 0.55
var drag_start := Vector2.ZERO
var drag_position := Vector2.ZERO
var dragging := false
var keyboard_charging := false
var keyboard_charge := 0.35

var flight_elapsed := 0.0
var flight_duration := 1.1
var shot_target := Vector2(0.5, 0.55)
var keeper_target := Vector2(0.5, 0.55)
var result_elapsed := 0.0
var idle_elapsed := 0.0

var trajectory_mesh: ImmediateMesh
var trajectory_instance: MeshInstance3D

var title_label: Label
var score_label: Label
var instruction_label: Label
var result_label: Label
var power_label: Label
var power_bar: ProgressBar
var next_button: Button
var reset_button: Button


func _ready() -> void:
	camera.look_at(Vector3(0.0, 1.15, 0.0), Vector3.UP)
	_build_pitch()
	_build_goal()
	_build_ball()
	_build_striker()
	_build_aim_marker()
	_build_ui()
	_reset_kick()


func _process(delta: float) -> void:
	idle_elapsed += delta

	if phase == "ready":
		ball.position = BALL_START
	elif phase == "aiming":
		_handle_keyboard_aim(delta)
		if keyboard_charging:
			keyboard_charge = clampf(keyboard_charge + delta * 0.62, 0.25, 1.0)
			power = keyboard_charge
			_update_aim_visuals()
	elif phase == "flight":
		flight_elapsed += delta
		var t := clampf(flight_elapsed / flight_duration, 0.0, 1.0)
		ball.position = _ball_position_at(t, shot_target, power)
		ball.rotation.x += delta * 13.0
		ball.rotation.z += delta * 8.0
		if t >= 1.0:
			_resolve_kick()
	elif phase == "result":
		result_elapsed += delta

	_update_ui()


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var touch := event as InputEventScreenTouch
		if touch.pressed:
			if phase == "ready":
				_begin_aim(touch.position)
		else:
			if phase == "aiming" and dragging:
				_shoot()
	elif event is InputEventScreenDrag:
		var drag := event as InputEventScreenDrag
		if phase == "aiming" and dragging:
			_update_aim(drag.position)
	elif event is InputEventMouseButton:
		var mouse_button := event as InputEventMouseButton
		if mouse_button.button_index == MOUSE_BUTTON_LEFT:
			if mouse_button.pressed:
				if phase == "ready":
					_begin_aim(mouse_button.position)
			else:
				if phase == "aiming" and dragging:
					_shoot()
	elif event is InputEventMouseMotion:
		var mouse_motion := event as InputEventMouseMotion
		if phase == "aiming" and dragging:
			_update_aim(mouse_motion.position)
	elif event is InputEventKey:
		var key := event as InputEventKey
		if key.pressed and not key.echo:
			match key.keycode:
				KEY_SPACE:
					if phase == "ready":
						_begin_keyboard_aim()
					elif phase == "result":
						_next_kick()
				KEY_ENTER:
					if phase == "result":
						_next_kick()
				KEY_R:
					_reset_match()
		elif not key.pressed and key.keycode == KEY_SPACE and keyboard_charging:
			keyboard_charging = false
			power = keyboard_charge
			_shoot()


func _begin_aim(screen_position: Vector2) -> void:
	phase = "aiming"
	dragging = true
	drag_start = screen_position
	drag_position = screen_position
	aim = Vector2(0.5, 0.55)
	power = 0.35
	result_label.visible = false
	next_button.visible = false
	_update_aim_visuals()


func _begin_keyboard_aim() -> void:
	phase = "aiming"
	keyboard_charging = true
	keyboard_charge = 0.35
	power = keyboard_charge
	result_label.visible = false
	next_button.visible = false
	_update_aim_visuals()


func _update_aim(screen_position: Vector2) -> void:
	drag_position = screen_position
	var drag_delta := screen_position - drag_start
	aim.x = clampf(0.5 + drag_delta.x / 520.0, -AIM_LIMIT, 1.0 + AIM_LIMIT)
	aim.y = clampf(0.55 - drag_delta.y / 460.0, -AIM_LIMIT, 1.0 + AIM_LIMIT)
	power = clampf(drag_delta.length() / 330.0, 0.25, 1.0)
	_update_aim_visuals()


func _handle_keyboard_aim(delta: float) -> void:
	var direction := Vector2.ZERO
	if Input.is_key_pressed(KEY_LEFT):
		direction.x -= 1.0
	if Input.is_key_pressed(KEY_RIGHT):
		direction.x += 1.0
	if Input.is_key_pressed(KEY_UP):
		direction.y += 1.0
	if Input.is_key_pressed(KEY_DOWN):
		direction.y -= 1.0

	if direction == Vector2.ZERO:
		return
	if phase == "ready":
		phase = "aiming"
		keyboard_charging = true
		keyboard_charge = 0.35

	aim += direction.normalized() * delta * 0.72
	aim.x = clampf(aim.x, -AIM_LIMIT, 1.0 + AIM_LIMIT)
	aim.y = clampf(aim.y, -AIM_LIMIT, 1.0 + AIM_LIMIT)
	_update_aim_visuals()


func _update_aim_visuals() -> void:
	aim_marker.visible = phase == "aiming"
	aim_marker.position = _target_to_world(aim) + Vector3(0.0, 0.0, 0.06)
	_update_trajectory()
	power_bar.value = power


func _shoot() -> void:
	if phase != "aiming":
		return

	dragging = false
	keyboard_charging = false
	shot_target = aim
	phase = "flight"
	flight_elapsed = 0.0
	flight_duration = lerpf(1.42, 0.86, power)
	aim_marker.visible = false
	trajectory_instance.visible = false
	result_label.visible = false
	next_button.visible = false

	keeper_target = _choose_keeper_target()
	keeper.start_dive(_target_to_world(keeper_target), flight_duration * 0.9)


func _choose_keeper_target() -> Vector2:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	var target := Vector2(rng.randf_range(0.08, 0.92), rng.randf_range(0.22, 0.88))

	# The keeper sometimes reads the shot, but not perfectly. This gives the
	# prototype readable decisions without making every shot a guaranteed goal.
	if rng.randf() < 0.42:
		target.x = clampf(shot_target.x + rng.randf_range(-0.17, 0.17), 0.02, 0.98)
		target.y = clampf(shot_target.y + rng.randf_range(-0.14, 0.14), 0.12, 0.95)
	return target


func _resolve_kick() -> void:
	shots += 1
	var target_world := _target_to_world(shot_target)
	var keeper_world := _target_to_world(keeper_target)
	var outcome := "goal"
	var message := "GOAL!"

	var inside_goal := shot_target.x >= 0.0 and shot_target.x <= 1.0 \
		and shot_target.y >= 0.0 and shot_target.y <= 1.0

	if not inside_goal:
		var near_post := absf(shot_target.x) <= 0.055 or absf(shot_target.x - 1.0) <= 0.055
		var near_bar := absf(shot_target.y) <= 0.06 or absf(shot_target.y - 1.0) <= 0.06
		if near_post or near_bar:
			outcome = "woodwork"
			message = "OFF THE WOODWORK!"
		else:
			outcome = "miss"
			message = "WIDE!"
	else:
		var glove_point := Vector2(keeper_world.x, keeper_world.y)
		var ball_point := Vector2(target_world.x, target_world.y)
		var save_radius := lerpf(1.02, 0.76, power)
		if glove_point.distance_to(ball_point) <= save_radius:
			outcome = "saved"
			message = "SAVED!"

	if outcome == "goal":
		goals += 1
		score += 1

	phase = "result"
	result_elapsed = 0.0
	result_label.text = message
	result_label.visible = true
	next_button.visible = true
	_update_ui()


func _next_kick() -> void:
	if phase == "result":
		_reset_kick()


func _reset_match() -> void:
	score = 0
	goals = 0
	shots = 0
	_reset_kick()


func _reset_kick() -> void:
	phase = "ready"
	aim = Vector2(0.5, 0.55)
	power = 0.55
	dragging = false
	keyboard_charging = false
	flight_elapsed = 0.0
	result_elapsed = 0.0
	ball.position = BALL_START
	ball.rotation = Vector3.ZERO
	keeper.reset()
	aim_marker.visible = false
	trajectory_instance.visible = false
	result_label.visible = false
	next_button.visible = false
	_update_ui()


func _ball_position_at(t: float, target: Vector2, shot_power: float) -> Vector3:
	var end_position := _target_to_world(target)
	var position := BALL_START.lerp(end_position, t)
	position.y += sin(PI * t) * (0.42 + shot_power * 0.72)
	return position


func _target_to_world(target: Vector2) -> Vector3:
	return Vector3(
		(target.x - 0.5) * GOAL_WIDTH,
		target.y * GOAL_HEIGHT,
		0.0
	)


func _update_trajectory() -> void:
	if trajectory_mesh == null:
		return
	trajectory_mesh.clear_surfaces()
	trajectory_mesh.surface_begin(Mesh.PRIMITIVE_LINE_STRIP)
	for i in range(25):
		var t := float(i) / 24.0
		trajectory_mesh.surface_add_vertex(_ball_position_at(t, aim, power))
	trajectory_mesh.surface_end()
	trajectory_instance.visible = phase == "aiming"


func _build_pitch() -> void:
	var grass_dark := _material(Color("#173f2d"), 0.96)
	var grass_light := _material(Color("#1c4d36"), 0.96)
	var line_material := _material(Color("#f2efe6"), 0.9)

	_add_box(Vector3(0.0, -0.12, 14.0), Vector3(44.0, 0.2, 42.0), grass_dark)
	for i in range(-4, 8):
		var stripe_material := grass_light if i % 2 == 0 else grass_dark
		_add_box(Vector3(0.0, 0.002, i * 3.0 + 8.0), Vector3(40.0, 0.012, 3.0), stripe_material)

	# Goal line, penalty area and goal area.
	_add_box(Vector3(0.0, 0.018, 0.0), Vector3(22.0, 0.02, 0.08), line_material)
	_add_box(Vector3(-11.0, 0.018, 8.25), Vector3(0.08, 0.02, 16.5), line_material)
	_add_box(Vector3(11.0, 0.018, 8.25), Vector3(0.08, 0.02, 16.5), line_material)
	_add_box(Vector3(0.0, 0.018, 16.5), Vector3(22.0, 0.02, 0.08), line_material)
	_add_box(Vector3(-6.0, 0.02, 2.75), Vector3(0.08, 0.02, 5.5), line_material)
	_add_box(Vector3(6.0, 0.02, 2.75), Vector3(0.08, 0.02, 5.5), line_material)
	_add_box(Vector3(0.0, 0.02, 5.5), Vector3(12.0, 0.02, 0.08), line_material)
	_add_cylinder(Vector3(0.0, 0.024, 11.0), 0.11, 0.015, line_material)

	# Simple stadium bowl and advertising boards.
	var stand_material := _material(Color("#25332f"), 0.92)
	var stand_alt := _material(Color("#31413b"), 0.92)
	for tier in range(3):
		_add_box(
			Vector3(0.0, 0.45 + tier * 0.62, -4.4 - tier * 1.15),
			Vector3(30.0, 0.9 + tier * 0.18, 1.35),
			stand_material if tier % 2 == 0 else stand_alt
		)

	var crowd_colors := [
		Color("#c9f04b"), Color("#f2efe6"), Color("#c2944a"),
		Color("#8fb8a5"), Color("#e07856"), Color("#6f8fb8")
	]
	for i in range(54):
		var row := i / 18
		var column := i % 18
		var crowd_material := _material(crowd_colors[i % crowd_colors.size()], 0.9)
		_add_box(
			Vector3(-13.5 + column * 1.59, 1.02 + row * 0.62, -3.72 - row * 1.15),
			Vector3(0.28, 0.42, 0.28),
			crowd_material
		)

	_add_box(Vector3(0.0, 0.42, -2.55), Vector3(18.0, 0.84, 0.16), _material(Color("#c9f04b"), 0.7))
	_add_box(Vector3(0.0, 0.42, -2.43), Vector3(7.0, 0.5, 0.03), _material(Color("#10382b"), 0.8))


func _build_goal() -> void:
	var post_material := _material(Color("#f7f7f2"), 0.32)
	post_material.metallic = 0.15
	var half_width := GOAL_WIDTH * 0.5

	_add_cylinder(Vector3(-half_width, GOAL_HEIGHT * 0.5, 0.0), 0.06, GOAL_HEIGHT, post_material)
	_add_cylinder(Vector3(half_width, GOAL_HEIGHT * 0.5, 0.0), 0.06, GOAL_HEIGHT, post_material)
	var crossbar := _add_cylinder(Vector3(0.0, GOAL_HEIGHT, 0.0), 0.06, GOAL_WIDTH, post_material)
	crossbar.rotation.z = PI * 0.5

	var net_material := StandardMaterial3D.new()
	net_material.albedo_color = Color(0.92, 0.96, 0.93, 0.58)
	net_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	net_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var net_mesh := ImmediateMesh.new()
	net_mesh.surface_begin(Mesh.PRIMITIVE_LINES, net_material)

	# Back of the net.
	for i in range(25):
		var x := -half_width + GOAL_WIDTH * float(i) / 24.0
		net_mesh.surface_add_vertex(Vector3(x, 0.0, -1.4))
		net_mesh.surface_add_vertex(Vector3(x, GOAL_HEIGHT, -1.4))
	for i in range(11):
		var y := GOAL_HEIGHT * float(i) / 10.0
		net_mesh.surface_add_vertex(Vector3(-half_width, y, -1.4))
		net_mesh.surface_add_vertex(Vector3(half_width, y, -1.4))

	# Side panels.
	for side in [-1.0, 1.0]:
		for i in range(6):
			var z := -1.4 + 1.4 * float(i) / 5.0
			net_mesh.surface_add_vertex(Vector3(side * half_width, 0.0, z))
			net_mesh.surface_add_vertex(Vector3(side * half_width, GOAL_HEIGHT, z))
		for i in range(11):
			var y := GOAL_HEIGHT * float(i) / 10.0
			net_mesh.surface_add_vertex(Vector3(side * half_width, y, 0.0))
			net_mesh.surface_add_vertex(Vector3(side * half_width, y, -1.4))

	# Roof panel.
	for i in range(25):
		var x := -half_width + GOAL_WIDTH * float(i) / 24.0
		net_mesh.surface_add_vertex(Vector3(x, GOAL_HEIGHT, 0.0))
		net_mesh.surface_add_vertex(Vector3(x, GOAL_HEIGHT, -1.4))
	for i in range(6):
		var z := -1.4 + 1.4 * float(i) / 5.0
		net_mesh.surface_add_vertex(Vector3(-half_width, GOAL_HEIGHT, z))
		net_mesh.surface_add_vertex(Vector3(half_width, GOAL_HEIGHT, z))

	net_mesh.surface_end()
	var net := MeshInstance3D.new()
	net.mesh = net_mesh
	net.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(net)


func _build_ball() -> void:
	var ball_material := _material(Color("#f8f7ef"), 0.42)
	var ball_mesh := SphereMesh.new()
	ball_mesh.radius = 0.11
	ball_mesh.height = 0.22
	ball_mesh.radial_segments = 32
	ball_mesh.rings = 16
	var sphere := MeshInstance3D.new()
	sphere.mesh = ball_mesh
	sphere.material_override = ball_material
	ball.add_child(sphere)

	var patch_material := _material(Color("#14171c"), 0.55)
	var patch_positions := [
		Vector3(0.0, 0.105, 0.0), Vector3(0.0, -0.105, 0.0),
		Vector3(0.105, 0.0, 0.0), Vector3(-0.105, 0.0, 0.0),
		Vector3(0.0, 0.0, 0.105), Vector3(0.0, 0.0, -0.105),
		Vector3(0.07, 0.07, 0.07), Vector3(-0.07, -0.07, -0.07)
	]
	for patch_position in patch_positions:
		var patch_mesh := SphereMesh.new()
		patch_mesh.radius = 0.026
		patch_mesh.height = 0.018
		patch_mesh.radial_segments = 10
		patch_mesh.rings = 5
		var patch := MeshInstance3D.new()
		patch.mesh = patch_mesh
		patch.material_override = patch_material
		patch.position = patch_position
		ball.add_child(patch)


func _build_striker() -> void:
	var striker := Node3D.new()
	striker.position = Vector3(-1.15, 0.0, 12.0)
	striker.rotation.y = 0.18
	add_child(striker)

	var kit := _material(Color("#244b86"), 0.76)
	var shorts := _material(Color("#f2efe6"), 0.84)
	var skin := _material(Color("#8d5a3b"), 0.8)
	var boots := _material(Color("#14171c"), 0.68)

	_add_capsule_to(striker, Vector3(0.0, 1.18, 0.0), 0.27, 0.88, kit)
	_add_sphere_to(striker, Vector3(0.0, 1.8, 0.0), 0.19, skin)
	_add_box_to(striker, Vector3(0.0, 0.78, 0.0), Vector3(0.54, 0.3, 0.32), shorts)
	_add_cylinder_to(striker, Vector3(-0.15, 0.38, 0.0), 0.085, 0.66, shorts)
	_add_cylinder_to(striker, Vector3(0.15, 0.38, 0.0), 0.085, 0.66, shorts)
	_add_box_to(striker, Vector3(-0.15, 0.07, 0.08), Vector3(0.19, 0.14, 0.32), boots)
	_add_box_to(striker, Vector3(0.15, 0.07, 0.08), Vector3(0.19, 0.14, 0.32), boots)


func _build_aim_marker() -> void:
	var marker_material := StandardMaterial3D.new()
	marker_material.albedo_color = Color("#c9f04b")
	marker_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 0.16
	ring_mesh.outer_radius = 0.23
	ring_mesh.rings = 32
	ring_mesh.ring_segments = 8
	var ring := MeshInstance3D.new()
	ring.mesh = ring_mesh
	ring.material_override = marker_material
	ring.rotation.x = PI * 0.5
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	aim_marker.add_child(ring)

	var dot_mesh := SphereMesh.new()
	dot_mesh.radius = 0.045
	dot_mesh.height = 0.09
	var dot := MeshInstance3D.new()
	dot.mesh = dot_mesh
	dot.material_override = marker_material
	dot.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	aim_marker.add_child(dot)

	var trajectory_material := StandardMaterial3D.new()
	trajectory_material.albedo_color = Color(0.79, 0.94, 0.29, 0.72)
	trajectory_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	trajectory_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	trajectory_mesh = ImmediateMesh.new()
	trajectory_instance = MeshInstance3D.new()
	trajectory_instance.mesh = trajectory_mesh
	trajectory_instance.material_override = trajectory_material
	trajectory_instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	trajectory_instance.visible = false
	add_child(trajectory_instance)


func _build_ui() -> void:
	var ui: Control = $CanvasLayer/UI
	next_button = $CanvasLayer/UI/NextButton
	reset_button = $CanvasLayer/UI/ResetButton
	next_button.pressed.connect(_next_kick)
	reset_button.pressed.connect(_reset_match)

	title_label = _make_label("ARENAHUB  ·  PENALTY 3D", 24, Color("#f7f4e9"))
	title_label.position = Vector2(24, 18)
	title_label.size = Vector2(520, 38)
	ui.add_child(title_label)

	score_label = _make_label("", 22, Color("#c9f04b"))
	score_label.anchor_left = 1.0
	score_label.anchor_right = 1.0
	score_label.offset_left = -340
	score_label.offset_right = -24
	score_label.offset_top = 18
	score_label.offset_bottom = 52
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ui.add_child(score_label)

	result_label = _make_label("", 58, Color("#c9f04b"))
	result_label.anchor_left = 0.5
	result_label.anchor_top = 0.5
	result_label.anchor_right = 0.5
	result_label.anchor_bottom = 0.5
	result_label.offset_left = -380
	result_label.offset_right = 380
	result_label.offset_top = -92
	result_label.offset_bottom = 20
	result_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	result_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	result_label.visible = false
	ui.add_child(result_label)

	instruction_label = _make_label("", 20, Color("#f7f4e9"))
	instruction_label.anchor_left = 0.5
	instruction_label.anchor_top = 1.0
	instruction_label.anchor_right = 0.5
	instruction_label.anchor_bottom = 1.0
	instruction_label.offset_left = -440
	instruction_label.offset_right = 440
	instruction_label.offset_top = -118
	instruction_label.offset_bottom = -78
	instruction_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	instruction_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ui.add_child(instruction_label)

	power_label = _make_label("Power  55%", 16, Color("#f7f4e9"))
	power_label.anchor_left = 0.5
	power_label.anchor_top = 1.0
	power_label.anchor_right = 0.5
	power_label.anchor_bottom = 1.0
	power_label.offset_left = -170
	power_label.offset_right = 170
	power_label.offset_top = -76
	power_label.offset_bottom = -54
	power_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ui.add_child(power_label)

	power_bar = ProgressBar.new()
	power_bar.min_value = 0.0
	power_bar.max_value = 1.0
	power_bar.value = power
	power_bar.show_percentage = false
	power_bar.anchor_left = 0.5
	power_bar.anchor_top = 1.0
	power_bar.anchor_right = 0.5
	power_bar.anchor_bottom = 1.0
	power_bar.offset_left = -170
	power_bar.offset_right = 170
	power_bar.offset_top = -52
	power_bar.offset_bottom = -34
	power_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var background := StyleBoxFlat.new()
	background.bg_color = Color(0.03, 0.08, 0.06, 0.72)
	background.corner_radius_top_left = 7
	background.corner_radius_top_right = 7
	background.corner_radius_bottom_left = 7
	background.corner_radius_bottom_right = 7
	var fill := StyleBoxFlat.new()
	fill.bg_color = Color("#c9f04b")
	fill.corner_radius_top_left = 7
	fill.corner_radius_top_right = 7
	fill.corner_radius_bottom_left = 7
	fill.corner_radius_bottom_right = 7
	power_bar.add_theme_stylebox_override("background", background)
	power_bar.add_theme_stylebox_override("fill", fill)
	ui.add_child(power_bar)


func _update_ui() -> void:
	if score_label == null:
		return
	score_label.text = "SCORE  %d   ·   GOALS  %d/%d" % [score, goals, shots]
	power_bar.value = power
	power_label.text = "Power  %d%%" % int(round(power * 100.0))

	match phase:
		"ready":
			instruction_label.text = "Drag to aim and set power. Release to shoot."
		"aiming":
			instruction_label.text = "Release to shoot  ·  farther drag = more power"
		"flight":
			instruction_label.text = "Ball in flight…"
		"result":
			instruction_label.text = "Tap Next kick or press Enter"


func _make_label(text: String, font_size: int, color: Color) -> Label:
	var label := Label.new()
	label.text = text
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	label.add_theme_color_override("font_outline_color", Color(0.02, 0.05, 0.04, 0.82))
	label.add_theme_constant_override("outline_size", 5)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func _material(color: Color, roughness: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	return material


func _add_box(at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _add_mesh(mesh, at, material)


func _add_cylinder(at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 20
	return _add_mesh(mesh, at, material)


func _add_mesh(mesh: Mesh, at: Vector3, material: Material) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.material_override = material
	instance.position = at
	add_child(instance)
	return instance


func _add_capsule_to(parent: Node3D, at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = height
	mesh.radial_segments = 16
	mesh.rings = 4
	return _add_mesh_to(parent, mesh, at, material)


func _add_sphere_to(parent: Node3D, at: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 20
	mesh.rings = 10
	return _add_mesh_to(parent, mesh, at, material)


func _add_cylinder_to(parent: Node3D, at: Vector3, radius: float, height: float, material: Material) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 16
	return _add_mesh_to(parent, mesh, at, material)


func _add_box_to(parent: Node3D, at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _add_mesh_to(parent, mesh, at, material)


func _add_mesh_to(parent: Node3D, mesh: Mesh, at: Vector3, material: Material) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.material_override = material
	instance.position = at
	parent.add_child(instance)
	return instance
